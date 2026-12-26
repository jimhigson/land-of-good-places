/**
 * **Puts the planetarium into a solved park and leaves everything else where
 * it is.**
 *
 * A new plot changes every decision the solver makes after it, so solving seed
 * 5 again with the planetarium moved every building in the park by 17 to 160
 * metres. Saved places and links to a spot are coordinates, so this adds the
 * building to the park that already ships instead: a plot on free ground, one
 * new path from its door to the Log Flume's, and only the trees and bushes
 * in the way of those two are taken away. `plotRadii.ts` leaves the plot out of
 * the park's size for the same reason.
 *
 * The result is judged like any park: `validate:parks` measures it whole.
 *
 * ```
 * git show d54e42aa7:parks/5.json > /tmp/park-5.json     # a park without the planetarium
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/add-planetarium.mts /tmp/park-5.json
 * LGP_SEEDS=5 pnpm run build:parks                       # measures it and stamps the manifest
 * ```
 *
 * The place and the path below were found for that one park. For another, or
 * after a new solve, look for free ground again.
 */
import { readFileSync } from 'node:fs';

import { PARK_MANIFEST } from '../src/world/parkManifest.ts';
import { checkedInParkText, parkFilePath, parkFileSha, readParksManifest, writeParksManifest, writeWhole } from './lib/checked-in-parks.mjs';

const SEED = 5;
/** The middle of the plot, between the Arcade and the Ferris Wheel. */
const AT = { x: 40, z: -20.5 };
/** From the Log Flume's path to the door. The door itself is added below. */
const PATH: readonly (readonly [number, number])[] = [
  [53.11985786834221, -17.7],
  [48.2, -17.7],
  [46.4, -14.1],
];
const PATH_WIDTH = 2.6;
/** Lawn kept clear beyond the plot and beside the path, metres. */
const PLOT_MARGIN = 0.3;
const PATH_MARGIN = 0.35;
/** The ground a trunk and a bush stand on, metres. */
const TREE_FOOT = 0.6;
const BUSH_FOOT = 0.85;
/**
 * One more tree goes, clear of the plot but beside it: she can climb it, and a
 * tap on the edge of the planetarium's picture on the map sent her up the tree
 * instead of to the door (`check:map-indoors`).
 */
const CLIMBING_TREE = { x: 30.128738791602856, z: -20.549812143383022 };

interface Entry { id: string; x: number; z: number; footprint: unknown; boundingRadius: number; entranceX: number; entranceZ: number; signYaw: number }
interface Park {
  features: {
    layout: { entries: Entry[] };
    pathGraph: { graph: { nodes: { id: string }[]; edges: { to: string }[] } };
    world: { trees: [number, number, ...unknown[]][]; bushes: [number, number, ...unknown[]][] };
  };
}

const source = process.argv[2];
if (source === undefined) throw new Error('add-planetarium: give the park file to add it to');
const park = JSON.parse(readFileSync(source, 'utf8')) as Park & Record<string, unknown>;
const { layout, pathGraph, world } = park.features;
if (layout.entries.some((e) => e.id === 'planetarium')) throw new Error(`add-planetarium: ${source} already has the planetarium`);

const plot = PARK_MANIFEST.find((e) => e.id === 'planetarium');
if (!plot?.door || !('reach' in plot.door)) throw new Error('add-planetarium: the manifest has no planetarium with a door');

// The door faces the camera, as `cameraFacing` plots do.
const signYaw = Math.PI / 4;
const door: [number, number] = [AT.x + Math.sin(signYaw) * plot.door.reach, AT.z + Math.cos(signYaw) * plot.door.reach];
const afterArcade = (ids: readonly string[]): number => {
  const at = ids.indexOf('arcade');
  if (at < 0) throw new Error('add-planetarium: this park has no arcade to follow');
  return at + 1;
};

layout.entries.splice(afterArcade(layout.entries.map((e) => e.id)), 0, {
  id: 'planetarium',
  ...AT,
  footprint: plot.footprint,
  boundingRadius: plot.boundingRadius,
  entranceX: door[0],
  entranceZ: door[1],
  signYaw,
});
const { nodes, edges } = pathGraph.graph;
nodes.splice(afterArcade(nodes.map((n) => n.id)), 0, { id: 'planetarium', kind: 'anchor', x: door[0], z: door[1] } as { id: string });
const points = [...PATH, door];
edges.splice(afterArcade(edges.map((e) => e.to)), 0, {
  from: 'ring',
  to: 'planetarium',
  paved: true,
  route: { name: 'spur-planetarium', width: PATH_WIDTH, closed: false, points },
} as { to: string });

const toSegment = (x: number, z: number, a: readonly [number, number], b: readonly [number, number]): number => {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz); // flat-ok: a dozen metres of lawn, and validate:parks measures the result on the sphere
};
const inTheWay = (x: number, z: number, foot: number): boolean =>
  Math.hypot(x - AT.x, z - AT.z) < plot.boundingRadius + PLOT_MARGIN + foot || // flat-ok: as above
  points.slice(1).some((b, i) => toSegment(x, z, points[i] as readonly [number, number], b) < PATH_WIDTH / 2 + PATH_MARGIN + foot);
const before = { trees: world.trees.length, bushes: world.bushes.length };
world.trees = world.trees.filter(([x, z]) => !inTheWay(x, z, TREE_FOOT) && !(x === CLIMBING_TREE.x && z === CLIMBING_TREE.z));
world.bushes = world.bushes.filter(([x, z]) => !inTheWay(x, z, BUSH_FOOT));

const root = process.cwd();
const manifest = readParksManifest(root);
const line = manifest?.seeds[String(SEED)];
if (!manifest || !line) throw new Error('add-planetarium: parks/manifest.json has no line for seed 5');
const text = checkedInParkText(park);
writeWhole(parkFilePath(root, SEED), text);
// The placement digest is `build:parks`'s to stamp, from the park as built.
writeParksManifest(root, { ...manifest, seeds: { ...manifest.seeds, [String(SEED)]: { ...line, file: parkFileSha(text) } } });
console.log(
  `add-planetarium: at ${AT.x}, ${AT.z}; took away ${before.trees - world.trees.length} trees and ${before.bushes - world.bushes.length} bushes. Now run LGP_SEEDS=5 pnpm run build:parks`,
);
