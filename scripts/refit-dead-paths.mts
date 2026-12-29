/**
 * **Takes the paths that go nowhere of their own out of the park that ships,
 * with what lined only them, and leaves everything else where it is.**
 *
 * Six of park 5's desire streets lay beside paving that joined the same two
 * spots already (`src/world/pathPurpose.ts`; `everyPathEarnsItsPaving`). The
 * generator lays none now, but solving the seed again would move every
 * building, and saved places are coordinates. So this lifts them, as
 * `refit-ferris-gate.mts` did the wheel's.
 *
 * ```
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/refit-dead-paths.mts
 * pnpm run save:park-answers && pnpm run validate:parks
 * ```
 *
 * Run it on a park that still has them; on one that has not, it says so and
 * writes nothing.
 */
import { readFileSync } from 'node:fs';

import { curvePoints, pathDivisions, routeCurve, type RouteDefinition } from '../src/world/paths.ts';
import { checkedInParkText, parkFilePath, parkFileSha, readParksManifest, writeParksManifest, writeWhole } from './lib/checked-in-parks.mjs';

const SEED = 5;
const GOING = new Set(['desire-4', 'desire-5', 'desire-6', 'desire-8', 'desire-9', 'desire-14']);
/** A lamp or a light pole within this of a path is that path's, and a wall within this; and of a path that stays, stays. */
const BESIDE = 3.5;
const WALL_BESIDE = 5.8;

type Spot = readonly [number, number];
interface Post { x: number; z: number }
interface Edge { paved: boolean; route: RouteDefinition }
interface Park {
  features: {
    pathGraph: { graph: { edges: Edge[] } };
    built: { desirePaths: { edges: Edge[] } };
    world: {
      walls: ({ from: Spot; to: Spot } | null)[];
      lamps: (Post | string)[];
      fairyPoles: { slots: (Post | null)[] }[];
      claims: [string, [number, { claims: unknown[] }][] | string][];
    };
  };
}

const root = process.cwd();
const park = JSON.parse(readFileSync(parkFilePath(root, SEED), 'utf8')) as Park & Record<string, unknown>;
const { pathGraph, built, world } = park.features;
const going = built.desirePaths.edges.filter((edge) => GOING.has(edge.route.name));
if (going.length === 0) {
  console.log('refit-dead-paths: this park has none of them; nothing written');
  process.exit(0);
}
if (going.length !== GOING.size) throw new Error(`refit-dead-paths: found ${going.length} of ${GOING.size} — a park solved since, with other streets under these names?`);

const far = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]); // flat-ok: a few metres of lawn, and validate:parks measures the result on the sphere
const lineOf = ({ route }: Edge): Spot[] => {
  const curve = routeCurve(route);
  return curvePoints(curve, pathDivisions(curve)).map((p) => [p.x, p.z]);
};
const claimsOf = (feature: string): [number, { claims: unknown[] }][] => {
  const found = world.claims.find(([name]) => name === feature)?.[1];
  if (!Array.isArray(found)) throw new Error(`refit-dead-paths: ${feature} claims nothing`);
  return found;
};

built.desirePaths.edges = built.desirePaths.edges.filter((edge) => !GOING.has(edge.route.name));
const before = going.flatMap(lineOf);
const after = [...pathGraph.graph.edges, ...built.desirePaths.edges].filter((edge) => edge.paved).flatMap(lineOf);
const near = (line: readonly Spot[], p: Spot, reach: number): boolean => line.some((q) => far(p, q) < reach);

// What lined the paving that went, and lines none that is there now.
const goes = (post: Post): boolean => near(before, [post.x, post.z], BESIDE) && !near(after, [post.x, post.z], BESIDE);
const taken: Record<string, Post[]> = { lamps: [], fairyLights: [] };
world.lamps = world.lamps.map((lamp) => (typeof lamp !== 'string' && goes(lamp) ? (taken['lamps']!.push(lamp), 'forgone') : lamp));
for (const run of world.fairyPoles) run.slots = run.slots.map((pole) => (pole && goes(pole) ? (taken['fairyLights']!.push(pole), null) : pole));
const walls: Spot[] = [];
world.walls = world.walls.map((wall, i) => {
  if (!wall) return wall;
  const along = Array.from({ length: 13 }, (_, k): Spot => [wall.from[0] + ((wall.to[0] - wall.from[0]) * k) / 12, wall.from[1] + ((wall.to[1] - wall.from[1]) * k) / 12]);
  if (along.some((p) => near(after, p, WALL_BESIDE)) || !along.some((p) => near(before, p, WALL_BESIDE))) return wall;
  walls.push(wall.from);
  const claimed = claimsOf('walls')[i];
  if (claimed) claimed[1].claims = [];
  return null;
});
for (const [feature, posts] of Object.entries(taken)) {
  const sections = claimsOf(feature);
  const left = sections.filter(([, c]) => {
    const [, x, z] = c.claims[0] as [number, number, number];
    return !posts.some((p) => far([p.x, p.z], [x, z]) < 0.01);
  });
  if (left.length !== sections.length - posts.length) throw new Error(`refit-dead-paths: took ${posts.length} from ${feature}, but ${sections.length - left.length} of its claims`);
  sections.splice(0, sections.length, ...left.map(([, c], i): [number, typeof c] => [i, c]));
}

const manifest = readParksManifest(root);
const line = manifest?.seeds[String(SEED)];
if (!manifest || !line) throw new Error('refit-dead-paths: parks/manifest.json has no line for seed 5');
const text = checkedInParkText(park);
writeWhole(parkFilePath(root, SEED), text);
writeParksManifest(root, { ...manifest, seeds: { ...manifest.seeds, [String(SEED)]: { ...line, file: parkFileSha(text) } } });
const spots = (posts: readonly Post[]): string => posts.map((p) => `(${p.x.toFixed(2)}, ${p.z.toFixed(2)})`).join(' ') || 'none';
console.log(
  `refit-dead-paths: lifted ${going.map((edge) => edge.route.name).join(', ')}\n` +
    `  gone: lamps ${spots(taken['lamps']!)}; light poles ${spots(taken['fairyLights']!)}; walls ${spots(walls.map(([x, z]) => ({ x, z })))}. Now run save:park-answers and validate:parks`,
);
