/**
 * **Puts Keeb-Kerb's house into a solved park and leaves everything else where
 * it is**: a plot on free ground, one path to it from the hotel's, and only the
 * trees and bushes in the way of those two taken away. Solving the seed again
 * would move every building. `plotRadii.ts` leaves the plot out of the park's
 * size for the same reason. `validate:parks` measures the result whole.
 *
 * ```
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/add-keeb-house.mts parks/5.json
 * pnpm run validate:parks              # before the next line, which solves a refused park again
 * LGP_SEEDS=5 pnpm run build:parks     # stamps the manifest
 * ```
 *
 * Found for the seed 5 park of 26 Dec 2026. After a new solve, look again.
 */
import { readFileSync } from 'node:fs';

import { PARK_MANIFEST } from '../src/world/parkManifest.ts';
import { checkedInParkText, parkFilePath, parkFileSha, readParksManifest, writeParksManifest, writeWhole } from './lib/checked-in-parks.mjs';

const SEED = 5;
const PLOT = 'stall.keebHouse';
/** The middle of the plot, in the wood behind the hotel. */
const AT = { x: 28, z: -85 };
/** From the hotel's path to the door. The door itself is added below. */
const PATH: readonly (readonly [number, number])[] = [
  [14.315335195522799, -67.64515613369099],
  [16.4, -73.2],
  [20.2, -78.6],
  [26.2, -77.6],
];
const PATH_WIDTH = 2.6;
/** Lawn kept clear beyond the plot and beside the path, metres. */
const PLOT_MARGIN = 0.3;
const PATH_MARGIN = 0.35;
/** The ground a trunk and a bush stand on, metres. */
const TREE_FOOT = 0.6;
const BUSH_FOOT = 0.85;
/** A tree clear of the plot that stands between the camera and the doorstep. */
const DOORSTEP_TREE = { x: 35.11, z: -81.29 };

/** Two street lamps: one by the door, beside his window, and one half way up the path. */
const LAMPS = [
  { x: 35.21, z: -83.16 },
  { x: 20, z: -74.7 },
] as const;
/** Lawn kept clear of bushes round a lamp, metres. */
const LAMP_MARGIN = 0.6;

interface Entry { id: string; x: number; z: number; footprint: unknown; boundingRadius: number; entranceX: number; entranceZ: number; signYaw: number }
interface Park {
  features: {
    layout: { entries: Entry[] };
    pathGraph: { graph: { nodes: { id: string }[]; edges: { to: string }[] } };
    world: { trees: [number, number, ...unknown[]][]; bushes: [number, number, ...unknown[]][]; lamps: unknown[] };
  };
}

const source = process.argv[2];
if (source === undefined) throw new Error('add-keeb-house: give the park file to add it to');
const park = JSON.parse(readFileSync(source, 'utf8')) as Park & Record<string, unknown>;
const { layout, pathGraph, world } = park.features;
if (layout.entries.some((e) => e.id === PLOT)) throw new Error(`add-keeb-house: ${source} already has the house`);

const plot = PARK_MANIFEST.find((e) => e.id === PLOT);
if (!plot?.door || !('reach' in plot.door)) throw new Error('add-keeb-house: the manifest has no house with a door');

// The door faces the camera, as `cameraFacing` plots do.
const signYaw = Math.PI / 4;
const door: [number, number] = [AT.x + Math.sin(signYaw) * plot.door.reach, AT.z + Math.cos(signYaw) * plot.door.reach];
layout.entries.push({
  id: PLOT,
  ...AT,
  footprint: plot.footprint,
  boundingRadius: plot.boundingRadius,
  entranceX: door[0],
  entranceZ: door[1],
  signYaw,
});
const { nodes, edges } = pathGraph.graph;
nodes.push({ id: PLOT, kind: 'stall', x: door[0], z: door[1] } as { id: string });
const points = [...PATH, door];
edges.push({
  from: 'ring',
  to: PLOT,
  paved: true,
  route: { name: `spur-${PLOT}`, width: PATH_WIDTH, closed: false, points },
} as { to: string });

const toSegment = (x: number, z: number, a: readonly [number, number], b: readonly [number, number]): number => {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz); // flat-ok: a dozen metres of lawn, and validate:parks measures the result on the sphere
};
const inTheWay = (x: number, z: number, foot: number): boolean =>
  Math.hypot(x - AT.x, z - AT.z) < plot.boundingRadius + PLOT_MARGIN + foot || // flat-ok: as above
  LAMPS.some((lamp) => Math.hypot(x - lamp.x, z - lamp.z) < LAMP_MARGIN + foot) || // flat-ok: as above
  points.slice(1).some((b, i) => toSegment(x, z, points[i] as readonly [number, number], b) < PATH_WIDTH / 2 + PATH_MARGIN + foot);
const before = { trees: world.trees.length, bushes: world.bushes.length };
world.trees = world.trees.filter(([x, z]) => !inTheWay(x, z, TREE_FOOT) && Math.hypot(x - DOORSTEP_TREE.x, z - DOORSTEP_TREE.z) > 0.1);
world.bushes = world.bushes.filter(([x, z]) => !inTheWay(x, z, BUSH_FOOT));

world.lamps.push(...LAMPS);

const root = process.cwd();
const manifest = readParksManifest(root);
const line = manifest?.seeds[String(SEED)];
if (!manifest || !line) throw new Error('add-keeb-house: parks/manifest.json has no line for seed 5');
const text = checkedInParkText(park);
writeWhole(parkFilePath(root, SEED), text);
// The placement digest is `build:parks`'s to stamp, from the park as built.
writeParksManifest(root, { ...manifest, seeds: { ...manifest.seeds, [String(SEED)]: { ...line, file: parkFileSha(text) } } });
console.log(
  `add-keeb-house: at ${AT.x}, ${AT.z}; took away ${before.trees - world.trees.length} trees and ${before.bushes - world.bushes.length} bushes. Now run LGP_SEEDS=5 pnpm run build:parks`,
);
