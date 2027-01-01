/**
 * **Refines the paths of the park that ships, and draws the map of it before
 * and after** (`lib/pathRefine.mts` says how). Writes nothing in the park.
 *
 * ```
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/refine-paths.mts <out folder> [name …]
 * ```
 */
import './headless-canvas.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Collider } from '@dimforge/rapier3d-compat';
import { buildHeadlessPark } from './park-harness.mts';
import { floorViewOf } from './lib/floorUnderfoot.mts';
import { SETS } from './lib/pathRefineSets.mts';
import { baseOf, census, placesOf, refine, relay, replant, type Params } from './lib/pathRefine.mts';
import { parkMap, svgOf, type MapPaths } from './lib/pathMap.mts';
import { parkFilePath } from './lib/checked-in-parks.mjs';
import { WALKER_PRICES } from '../src/world/NavGrid.ts';
import { restoreLatticeState } from '../src/world/paths.ts';
import { PATH_GRAPH } from '../src/world/pathGraph.ts';

const [out = '.', ...only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const { world } = buildHeadlessPark();
// The wall of the Penguin House's room that is not drawn is left standing round
// the middle of the park (`penguinHouse/room.ts` takes the dome out of the room
// before its solid is placed), where nobody is meant to meet it: not walked round here.
const astray = new Set<Collider>();
for (let a = 0; a < 2 * Math.PI; a += 0.05)
  for (const r of [14.2, 14.5, 14.8]) for (const c of world.physics.groundBlockers(Math.cos(a) * r, Math.sin(a) * r, 0.4, 1.3) ?? []) if (world.physics.infoOf(c)?.what === 'penguin house wall (not drawn)') astray.add(c);
for (const c of new Map([...astray].map((c) => [c.handle, c])).values()) world.physics.remove(c);
console.log(`${new Set([...astray].map((c) => c.handle)).size} solid(s) of the Penguin House's room found round the middle of the park, left out`);
const view = { ...floorViewOf(world), routeConnectors: () => world.building.connectors.all };
const base = baseOf();
const lawn = world.interactZones().flatMap((z) => (z.id === 'hotAirBalloon-booth' || z.id === 'fireworks-picnic' ? [{ id: z.id, x: z.standX, z: z.standZ }] : []));
const places = placesOf(PATH_GRAPH, lawn);
console.log(`${places.length} places: ${places.map((p) => p.id).join(', ')}`);
const planted = JSON.parse(readFileSync(parkFilePath(process.cwd(), 5), 'utf8')).features.world.trees as (readonly [number, number] | string | null)[];
const map = parkMap(world, planted.flatMap((t) => (Array.isArray(t) ? [[t[0], t[1]] as const] : [])));

const caption = (params: Params | null): string[] => (params ? [`grass costs ${params.grass} x paving`, `paved at ${params.m} walks or more`, `lifted under ${params.n}`, params.shape === 'streets' ? 'on the street grid' : 'where the feet went'] : []);
const draw = (name: string, title: string, lines: string[], paths: MapPaths): void => {
  const svg = join(out, `${name}.svg`);
  writeFileSync(svg, svgOf(map, places, title, lines, paths));
  execFileSync('magick', ['-font', '/System/Library/Fonts/Supplemental/Arial.ttf', svg, join(out, `${name}.png`)]);
};
const rows: string[] = [];
const row = (name: string, now: ReturnType<typeof census>, more: string): string[] => {
  rows.push(`| ${name} | ${now.length.toFixed(0)} | ${now.unused.toFixed(0)} | ${now.grassMetres.toFixed(0)} | ${now.round.toFixed(3)} | ${more} |`);
  return [
    `${now.length.toFixed(0)} m of path, ${now.unused.toFixed(0)} m of it unused`,
    `${now.grassMetres.toFixed(0)} m of grass walked in ${now.runs.length} walks; a walk is ${now.round.toFixed(2)} x the straight line`,
  ];
};
const held = new Set(base.approaches);
if (only.length === 0 || only.includes('before')) {
  const now = census(view, places, held, WALKER_PRICES);
  if (now.lost.length) console.log(`no way: ${now.lost.join('; ')}`);
  draw('before', 'Before: the park as it is', [...row('before', now, '- | - | -')], { census: now, lifted: [], added: [], felled: [], planted: [] });
}
for (const [name, params] of Object.entries(SETS)) {
  if (only.length > 0 && !only.includes(name)) continue;
  const started = performance.now();
  console.log(`\n${name}: ${JSON.stringify(params)}`);
  const made = refine(view, base, places, params, (s) => console.log(s));
  for (const line of made.refused) console.log(`  refused ${line}`);
  // Every map by one ruler: how the children of the game walk.
  const now = census(view, places, held, WALKER_PRICES);
  const clear = (x: number, z: number): boolean => !(view.physics.groundBlockers(x, z, 1.6, 4) ?? []).some((c) => !c.isSensor());
  const { felled, planted } = replant(made.edges, made.lifted, map.trees, clear);
  const added = made.added;
  draw(name, `After: ${name}`, [caption(params).join(', '), ...row(name, now, `${made.rounds}${made.settled ? '' : '+'} | ${felled.length} | ${planted.length}`), `${made.rounds} rounds${made.settled ? '' : ', not settled'}; ${felled.length} trees removed, ${planted.length} added`], { census: now, lifted: made.lifted, added, felled, planted });
  writeFileSync(join(out, `${name}.json`), JSON.stringify({ params, edges: made.edges, felled, planted, lifted: made.lifted }));
  console.log(`  ${made.rounds} rounds in ${((performance.now() - started) / 1000).toFixed(0)} s; at its own price ${made.census.grassMetres.toFixed(0)} m of grass walked, ${made.census.unused.toFixed(0)} m unused`);
}
restoreLatticeState(base.lattice);
relay(base, base.graph.edges);
console.log(`\n| map | path m | unused m | grass walked m | walk / straight | rounds | trees removed | trees added |\n|---|---|---|---|---|---|---|---|\n${rows.join('\n')}`);
process.exit(0);
