/**
 * **Writes the maps of the plain path rule as json**, for the page that shows
 * them (`lib/pathRule.mts`, `lib/pathHeat.mts`). Writes nothing in the park.
 *
 *   node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/path-maps.mts <out folder> base|A|B1|B2|B3 …
 */
import './headless-canvas.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Collider } from '@dimforge/rapier3d-compat';
import { buildHeadlessPark } from './park-harness.mts';
import { floorViewOf } from './lib/floorUnderfoot.mts';
import { baseOf, lineOf, nearestOn, placesOf, replant, type Spot } from './lib/pathRefine.mts';
import { NAMES, parkMap } from './lib/pathMap.mts';
import { byTheRule, clearAway, solidsOf, type Result } from './lib/pathRule.mts';
import { WEAR, wornPaths } from './lib/pathHeat.mts';
import { parkFilePath } from './lib/checked-in-parks.mjs';
import { PATH_GRAPH } from '../src/world/pathGraph.ts';
import { PARK_LAYOUT } from '../src/world/parkLayout.ts';
import { PLAZA } from '../src/world/paths.ts';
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

const clearOf = (x: number, z: number): boolean => !(view.physics.groundBlockers(x, z, 1.6, 4) ?? []).some((c) => !c.isSensor());
const report = (name: string, params: unknown, made: Result, more: object = {}): void => {
  const old = todays.map((t) => t.line);
  const paths = made.stretches.filter((s) => s.own > 0.3).map((s) => {
    const kept = s.line.filter((p) => nearestOn(old, p).off < 0.9).length > s.line.length / 2;
    return { line: s.line, width: s.edge.route.width, walks: s.walks, own: s.own, state: kept ? 'kept' : 'added' };
  });
  const now = made.stretches.map((s) => s.line);
  const removed: { line: Spot[]; width: number }[] = [];
  for (const { line, width } of todays) {
    let piece: Spot[] = [];
    for (const p of [...line, null]) {
      if (p && nearestOn(now, p).off >= 0.9) piece.push(p);
      else { if (piece.length > 3) removed.push({ line: piece, width }); piece = []; }
    }
  }
  const metres = (line: readonly Spot[]): number => line.reduce((n, p, i) => n + (i ? Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) : 0), 0); // flat-ok: a map
  // Paths of today's that ran one over another are one path taken up.
  const seen: Spot[][] = [];
  let removedMetres = 0;
  for (const r of removed) { removedMetres += metres(r.line.filter((p) => nearestOn(seen, p).off >= 0.9)); seen.push(r.line); }
  const { felled, planted: put } = name === 'before' ? { felled: [], planted: [] } : replant(made.edges, removed.map((r) => r.line), trees, clearOf);
  const totals = { path: made.metres, added: paths.filter((p) => p.state === 'added').reduce((n, p) => n + p.own, 0), removed: removedMetres, unused: made.stretches.reduce((n, s) => n + (s.walks ? 0 : s.own), 0), grass: made.grassMetres, walkOverStraight: made.round, rounds: made.rounds, settled: made.settled, circle: made.circle, lost: made.lost };
  write(name, { params, paths, removed, grass: made.grass.map(({ line, walks, why, metres: m }) => ({ line, walks, metres: m, why: why ?? '' })), treesOut: felled, treesIn: put, totals, ...more });
  console.log(`${name}: ${JSON.stringify({ ...totals, lost: made.lost.length })} trees out ${felled.length} in ${put.length}`);
  for (const g of made.grass) console.log(`  ${g.walks} x ${g.metres.toFixed(0)} m (${g.line[0]!.map(Math.round).join(', ')}) to (${g.line[g.line.length - 1]!.map(Math.round).join(', ')}): ${g.why ?? ''}`);
};

const solids = solidsOf(world);
if (wanted.includes('before')) report('before', {}, byTheRule(world, view, base, today, places, solids, 0, console.log));
if (wanted.includes('A')) report('A', { start: "today's paths" }, byTheRule(world, view, base, today, places, solids, 15, console.log));
for (const name of ['B1', 'B2', 'B3'] as const) {
  if (!wanted.includes(name)) continue;
  const reach = GARDEN_PLAY_BOUNDARY.maxRadius;
  const all: Spot[] = [];
  for (let z = -reach; z <= reach; z += 1) for (let x = -reach; x <= reach; x += 1) all.push([x, z]);
  clearAway(world, all, 0.8);
  const worn = wornPaths(view, base, places, solids, WEAR[name], console.log);
  report(name, { start: 'nothing', ...WEAR[name] }, byTheRule(world, view, base, worn.edges, places, solids, 15, console.log), { heat: { first: worn.first, last: worn.last } });
}
process.exit(0);
