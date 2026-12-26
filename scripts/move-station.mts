/**
 * **Moves Sunny Side round the track in the park that ships, and leaves
 * everything else where it is.**
 *
 * Solving seed 5 again under the new spacing rule would move every building,
 * and saved places are coordinates. So this moves the one station along the
 * track that is there, gives it a new short path off the Water Fight's, and
 * takes away its old one, the link from it to Bluebell Halt (now half a loop
 * away) and the few bushes in the way.
 *
 * ```
 * git show 225564c54:parks/5.json > /tmp/park-5.json     # a park 5 with the stations together
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/move-station.mts /tmp/park-5.json
 * pnpm run validate:parks                                # says "placement moved", or why not
 * LGP_SEEDS=5 pnpm run build:parks                       # then stamps the manifest
 * ```
 *
 * The place was found for this one park. It works on it with or without the
 * planetarium (`feat/planetarium`), which touches nothing near here.
 */
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';

import { TRAIN_PLAN } from '../src/world/train/plan.ts';
import { curvePoints, pathDivisions, routeCurve, type RouteDefinition } from '../src/world/paths.ts';
import { PLATFORM_LENGTH, stationSpread } from '../src/world/train/clearance.ts';
import { stationsAt } from '../procgen/world/train/stations.ts';
import { checkedInParkText, parkFilePath, parkFileSha, readParksManifest, writeParksManifest, writeWhole } from './lib/checked-in-parks.mjs';

const SEED = 5;
const MOVED = 'Sunny Side';
/**
 * Where the new path leaves the Water Fight's: its corner behind the booth.
 * Any nearer the booth, a garden wall is in the way.
 */
const CORNER = { path: 'spur-waterFight', x: 38, z: 72 };
/** Where along x the path meets the platform, metres: past the lamp beside it. */
const ARRIVE_X = 39.4;
/** The far stretch of the loop, where that platform is. */
const SEARCH = { from: 30, to: 60 };
const PATH_WIDTH = 2.6;
/** The ground a bush stands on, metres, and the lawn between it and the path. */
const BUSH_FOOT = 0.85;
const MARGIN = 0.35;

interface Station { name: string; distance: number; standX: number; standZ: number }
interface Park {
  features: {
    train: { stations: Station[] };
    pathGraph: { graph: { nodes: { id: string; x: number; z: number }[]; edges: { from: string; to: string; route: RouteDefinition & { points: (readonly [number, number])[] } }[] } };
    world: { bushes: [number, number, ...unknown[]][] };
  };
}

const source = process.argv[2];
if (source === undefined) throw new Error('move-station: give the park file to move it in');
const park = JSON.parse(readFileSync(source, 'utf8')) as Park & Record<string, unknown>;
const { train, pathGraph, world } = park.features;
const { route } = TRAIN_PLAN;

const index = train.stations.findIndex((s) => s.name === MOVED);
const old = train.stations[index];
if (!old) throw new Error(`move-station: no ${MOVED} in ${source}`);
const at = (distance: number): (typeof TRAIN_PLAN.stations)[number] => {
  const found = stationsAt(route, train.stations.map((s, i) => (i === index ? distance : s.distance)))[index];
  if (!found) throw new Error('move-station: no station came back');
  return found;
};
let moved = at(SEARCH.from);
for (let d = SEARCH.from; d <= SEARCH.to; d += 0.05) {
  const here = at(d);
  if (Math.abs(here.leadX - ARRIVE_X) < Math.abs(moved.leadX - ARRIVE_X)) moved = here;
}
const flat = (s: Station): { distance: number; x: number; z: number } => ({ distance: s.distance, x: s.standX, z: s.standZ });
for (const other of train.stations) {
  if (other === old) continue;
  const spread = stationSpread(flat(moved), flat(other), route.length, train.stations.length);
  if (spread < 1) throw new Error(`move-station: still only ${(spread * 100).toFixed(0)}% of the way from ${other.name} it must be`);
}
train.stations[index] = { ...moved };

const id = `station-${index}`;
const { nodes, edges } = pathGraph.graph;
const node = nodes.find((n) => n.id === id);
const spur = edges.find((e) => e.to === id && e.from === 'ring');
if (!node || !spur) throw new Error(`move-station: ${id} has no node or no path`);
Object.assign(node, { x: moved.standX, z: moved.standZ });
// On the line that path is drawn along, which rounds the corner.
const joined = edges.find((e) => e.route.name === CORNER.path);
if (!joined) throw new Error(`move-station: no ${CORNER.path} to join`);
const drawn = routeCurve(joined.route);
const branch = curvePoints(drawn, pathDivisions(drawn)).reduce((a, b) =>
  Math.hypot(b.x - CORNER.x, b.z - CORNER.z) < Math.hypot(a.x - CORNER.x, a.z - CORNER.z) ? b : a, // flat-ok: a corner of one path
);
const path: (readonly [number, number])[] = [[branch.x, branch.z], [moved.leadX, moved.leadZ], [moved.approachX, moved.approachZ], [moved.standX, moved.standZ]];
spur.route.points = path;
pathGraph.graph.edges = edges.filter((e) => e === spur || (e.from !== id && e.to !== id));

const toSegment = (x: number, z: number, a: readonly [number, number], b: readonly [number, number]): number => {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz); // flat-ok: a dozen metres of lawn, and validate:parks measures the result on the sphere
};
const along = route.tangentAt(moved.distance, new Vector3());
const end = (sign: number): readonly [number, number] => [moved.standX + along.x * sign * (PLATFORM_LENGTH / 2), moved.standZ + along.z * sign * (PLATFORM_LENGTH / 2)];
/** The platform with its canopy, and the path to it. */
const ground: readonly (readonly [readonly [number, number], readonly [number, number], number])[] = [
  [end(-1), end(1), 1.6],
  ...path.slice(1).map((b, i) => [path[i] as readonly [number, number], b, PATH_WIDTH / 2] as const),
];
const bushes = world.bushes.length;
world.bushes = world.bushes.filter(([x, z]) => !ground.some(([a, b, half]) => toSegment(x, z, a, b) < half + MARGIN + BUSH_FOOT));

const root = process.cwd();
const manifest = readParksManifest(root);
const line = manifest?.seeds[String(SEED)];
if (!manifest || !line) throw new Error('move-station: parks/manifest.json has no line for seed 5');
const text = checkedInParkText(park);
writeWhole(parkFilePath(root, SEED), text);
writeParksManifest(root, { ...manifest, seeds: { ...manifest.seeds, [String(SEED)]: { ...line, file: parkFileSha(text) } } });
console.log(
  `move-station: ${MOVED} from (${old.standX.toFixed(1)}, ${old.standZ.toFixed(1)}) to (${moved.standX.toFixed(1)}, ${moved.standZ.toFixed(1)}), ` +
    `${moved.distance.toFixed(1)} m along; took away ${bushes - world.bushes.length} bushes. Now run validate:parks`,
);
