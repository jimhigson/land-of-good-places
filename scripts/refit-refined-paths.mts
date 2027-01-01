/**
 * **Puts refined paths into the park that ships**: the edges `refine-paths.mts`
 * wrote out beside its map, the trees it felled and planted, and what lines a
 * path (lamps, light poles, garden walls, bushes) taken off the new paving and
 * from beside the lifted. Nothing else moves.
 *
 * ```
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/refit-refined-paths.mts <out folder>/3-busy-paths.json
 * LGP_SEEDS=5 pnpm run save:park-answers && pnpm run validate:parks
 * ```
 */
import './headless-canvas.mjs';
import { readFileSync } from 'node:fs';
import { buildHeadlessPark } from './park-harness.mts';
import { baseOf, lineOf, relay } from './lib/pathRefine.mts';
import { checkedInParkText, parkFilePath, parkFileSha, readParksManifest, writeParksManifest, writeWhole } from './lib/checked-in-parks.mjs';
import { LAMP_RADIUS } from '../src/world/LampPosts.ts';
import { distanceToPath, type PathEdge } from '../src/world/pathGraph.ts';
import { lampFits, lampSlots, slotCandidates } from '../procgen/world/lampBuilder.ts';
import { lawnScraps } from '../procgen/world/lawnScraps.ts';

const SEED = 5;
/** As `refit-dead-paths.mts`: a post within this of a path is that path's, and a wall within this. */
const BESIDE = 3.5;
const WALL_BESIDE = 5.8;
/** Nearer the paving than this, a post or a bush is in the way of it (`LAMP_PATH_GAP`, and a bush's own reach). */
const POST_GAP = 0.9;
const BUSH_GAP = 1.3;
const WALL_GAP = 0.9;

type Spot = readonly [number, number];
interface Post { x: number; z: number }
type Row = [number, number, ...unknown[]];

const [from] = process.argv.slice(2);
if (!from) throw new Error('refit-refined-paths: name the .json refine-paths.mts wrote');
const made = JSON.parse(readFileSync(from, 'utf8')) as { edges: PathEdge[]; felled: Spot[]; planted: Spot[]; lifted: Spot[][] };
const root = process.cwd();
const park = JSON.parse(readFileSync(parkFilePath(root, SEED), 'utf8'));
const { pathGraph, built, world } = park.features;
if (built.desirePaths.edges.length === 0 && JSON.stringify(pathGraph.graph.edges) === JSON.stringify(made.edges)) {
  console.log('refit-refined-paths: this park has them already; nothing written');
  process.exit(0);
}

const { world: standing } = buildHeadlessPark();
const base = baseOf();
const far = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]); // flat-ok: a few metres of lawn, and validate:parks measures the result on the sphere
const old = new Set(base.graph.edges.map((e) => JSON.stringify(e.route.points)));
/** How far every spot asked about below was from the paving before: what stood by it then does not stand in its way. */
const spotsOf = (wall: { from: Spot; to: Spot }): Spot[] => Array.from({ length: 25 }, (_, k): Spot => [wall.from[0] + ((wall.to[0] - wall.from[0]) * k) / 24, wall.from[1] + ((wall.to[1] - wall.from[1]) * k) / 24]);
const was = new Map<string, number>();
const note = (x: number, z: number): unknown => was.set(`${x},${z}`, distanceToPath(x, z));
for (const l of world.lamps) if (typeof l !== 'string') note(l.x, l.z);
for (const run of world.fairyPoles) for (const p of run.slots) if (p) note(p.x, p.z);
for (const b of world.bushes) note(b[0], b[1]);
for (const wall of world.walls) if (wall) for (const [x, z] of spotsOf(wall)) note(x, z);
relay(base, made.edges);
const off = (x: number, z: number): number => distanceToPath(x, z);
/** New paving comes nearer than `gap`. */
const inTheWay = (x: number, z: number, gap: number): boolean => off(x, z) < gap && off(x, z) < was.get(`${x},${z}`)! - 0.05;

const claimsOf = (feature: string): [number, { claims: unknown[][] }][] => {
  const found = world.claims.find(([name]: [string]) => name === feature)?.[1];
  if (!Array.isArray(found)) throw new Error(`refit-refined-paths: ${feature} claims nothing`);
  return found;
};
/** In the way of the paving, or beside a path that went and no other. */
const goes = (x: number, z: number, gap: number, beside: number): boolean => inTheWay(x, z, gap) || (off(x, z) > beside && was.get(`${x},${z}`)! <= beside && made.lifted.some((line) => line.some((p) => far(p, [x, z]) < beside + 1.4)));

const taken: Record<string, Post[]> = { lamps: [], fairyLights: [] };
world.lamps = world.lamps.map((l: Post | string) => (typeof l !== 'string' && goes(l.x, l.z, POST_GAP, BESIDE) ? (taken['lamps']!.push(l), 'forgone') : l));
for (const run of world.fairyPoles) run.slots = run.slots.map((p: Post | null) => (p && goes(p.x, p.z, POST_GAP, BESIDE) ? (taken['fairyLights']!.push(p), null) : p));
for (const [feature, posts] of Object.entries(taken)) {
  const sections = claimsOf(feature);
  const left = sections.filter(([, c]) => !posts.some((p) => far([p.x, p.z], [c.claims[0]![1] as number, c.claims[0]![2] as number]) < 0.01));
  if (left.length !== sections.length - posts.length) throw new Error(`refit-refined-paths: took ${posts.length} from ${feature}, but ${sections.length - left.length} of its claims`);
  sections.splice(0, sections.length, ...left.map(([, c], i): [number, typeof c] => [i, c]));
}
const walls: Spot[] = [];
world.walls = world.walls.map((wall: { from: Spot; to: Spot } | null, i: number) => {
  if (!wall) return wall;
  const along = spotsOf(wall);
  const alone = along.every(([x, z]) => off(x, z) > WALL_BESIDE - 1.4) && along.some(([x, z]) => was.get(`${x},${z}`)! <= WALL_BESIDE - 1.4);
  if (!alone && !along.some(([x, z]) => inTheWay(x, z, WALL_GAP))) return wall;
  walls.push(wall.from);
  claimsOf('walls')[i]![1].claims = [];
  return null;
});
const bushes = world.bushes.length;
world.bushes = (world.bushes as Row[]).filter(([x, z]) => !inTheWay(x, z, BUSH_GAP) && !made.planted.some((p) => far(p, [x, z]) < 1.6));

const trees = (world.trees as Row[]).filter(([x, z]) => !made.felled.some((t) => far(t, [x, z]) < 0.01));
const fellCount = world.trees.length - trees.length;
if (fellCount !== made.felled.length) throw new Error(`refit-refined-paths: felled ${fellCount} of ${made.felled.length}`);
// A planted tree is one of the park's own kinds, rolled from a state of its own.
let identity = Math.max(...trees.map((t) => t[5] as number));
for (const [i, [x, z]] of made.planted.entries()) trees.push([x, z, (['lollipop', 'stack', 'blossom'] as const)[i % 3], 0, (0x9e3779b9 * (i + 1)) >>> 0, (identity += 1)]);
world.trees = trees;

// Lamps along the new paths, by the lamps' own rule.
const lamps = world.lamps.filter((l: Post | string) => typeof l !== 'string').map((l: Post): Spot => [l.x, l.z]);
const fresh = made.edges.filter((e) => e.paved && e.route.name.startsWith('refined-') && !old.has(JSON.stringify(e.route.points)));
const lit: Spot[] = [];
for (const slot of lampSlots(fresh.map((e) => e.route))) {
  for (const [x, z] of slotCandidates(slot)) {
    if (made.planted.some((t) => far(t, [x, z]) < 2) || !lampFits(x, z, [...lamps, ...lit], standing.physics)) continue;
    lit.push([x, z]);
    break;
  }
}
const sections = claimsOf('lamps');
for (const [x, z] of lit) {
  world.lamps.push({ x, z });
  sections.push([sections.length, { claims: [[0, x, z, LAMP_RADIUS]] }]);
}

pathGraph.graph.edges = made.edges;
built.desirePaths.edges = [];
const scraps = lawnScraps();
built.desirePaths.fills = scraps.fills;

const manifest = readParksManifest(root);
const text = checkedInParkText(park);
writeWhole(parkFilePath(root, SEED), text);
writeParksManifest(root, { ...manifest, seeds: { ...manifest.seeds, [String(SEED)]: { ...manifest.seeds[String(SEED)], file: parkFileSha(text) } } });
const length = made.edges.filter((e) => e.paved).reduce((n, e) => n + lineOf(e.route).length / 2, 0);
console.log(
  `refit-refined-paths: ${made.edges.length} paths (about ${length.toFixed(0)} m as drawn), ${fresh.length} new\n` +
    `  gone: ${taken['lamps']!.length} lamps, ${taken['fairyLights']!.length} light poles, ${walls.length} walls, ${bushes - world.bushes.length} bushes, ${fellCount} trees\n` +
    `  added: ${lit.length} lamps, ${made.planted.length} trees; ${scraps.fills.length} scraps of lawn paved, ${scraps.slits} slits left. Now run save:park-answers and validate:parks`,
);
process.exit(0);
