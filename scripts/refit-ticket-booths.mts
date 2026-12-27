/**
 * **Stands the Dodgems' and the Water Fight's ticket booths beside their rides
 * in the park that ships, and leaves everything else where it is.**
 *
 * Solving seed 5 again would move every building, and saved places are
 * coordinates. So this takes away the two old stalls' plots and the paths that
 * led only to them, with the lamps and light poles along those, stands each
 * booth in the first spot the rule gives (`src/world/ticketBooth/spots.ts`),
 * carries the ride's path on to it, and clears what stood before it.
 *
 * ```
 * git show origin/main:parks/5.json > /tmp/park-5.json   # a park 5 with the old stalls
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/refit-ticket-booths.mts /tmp/park-5.json
 * pnpm run validate:parks                                # says "placement moved", or why not
 * LGP_SEEDS=5 pnpm run build:parks                       # then stamps the manifest
 * ```
 */
import { readFileSync } from 'node:fs';

import type { Claim } from '../src/boot/groundClaims.ts';
import { shapesOverlap } from '../src/boot/groundClaims.ts';
import { PLAYER_RADIUS } from '../src/core/constants.ts';
import { boothClaims, TICKET_BOOTH_BOX } from '../src/minigames/boothFootprint.ts';
import { curvePoints, pathDivisions, routeCurve, type RouteDefinition } from '../src/world/paths.ts';
import { BOOTH_FACING, BOOTH_PATH_WIDTH, BOOTH_RIDES, boothApproach, boothOpenGround, boothSpots, boothStand, type BoothRideId } from '../src/world/ticketBooth/spots.ts';
import { checkedInParkText, parkFilePath, parkFileSha, readParksManifest, writeParksManifest, writeWhole } from './lib/checked-in-parks.mjs';
import { writeClaim } from '../procgen/world/parkFileWriter.ts';

const SEED = 5;
/** Which section of the stalls' claims is which ride's: its place among the stalls (`STALL_PLACEMENTS`). */
const SECTION: Readonly<Record<BoothRideId, number>> = { waterFight: 1, dodgems: 3 };
/** The path the solver laid of its own accord, and only to the old Dodgems stall. */
const OLD_SHORTCUT = 'desire-13';
/** The same for a wall, from the middle of the path (`wallsRunAlongsideAPath`). */
const WALL_BESIDE = 5.8;
/** A lamp or a light pole within this of a path is that path's, metres; and of a path that stays, stays. */
const BESIDE = 3.5;

type Spot = readonly [number, number];
interface Post { x: number; z: number }
interface Edge { from: string; to: string; paved: boolean; route: RouteDefinition }
interface Park {
  features: {
    layout: { entries: { id: string; x: number; z: number; entranceX: number; entranceZ: number }[] };
    pathGraph: { graph: { nodes: { id: string; x: number; z: number }[]; edges: Edge[] } };
    built: { desirePaths: { edges: Edge[] } };
    world: {
      walls: ({ from: Spot; to: Spot } | null)[];
      lamps: (Post | string)[];
      fairyPoles: { slots: (Post | null)[] }[];
      claims: [string, [number, { claims: unknown[] }][] | string][];
    };
  };
}

const source = process.argv[2];
if (source === undefined) throw new Error('refit-ticket-booths: give the park file to refit');
const park = JSON.parse(readFileSync(source, 'utf8')) as Park & Record<string, unknown>;
const { layout, pathGraph, built, world } = park.features;
const { graph } = pathGraph;
const far = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]); // flat-ok: a few metres of lawn, and validate:parks measures the result on the sphere
const pointsOf = (route: RouteDefinition): Spot[] => {
  const curve = routeCurve(route);
  return curvePoints(curve, pathDivisions(curve)).map((p) => [p.x, p.z]);
};
const claimsOf = (feature: string): [number, { claims: unknown[] }][] => {
  const found = world.claims.find(([name]) => name === feature)?.[1];
  if (!Array.isArray(found)) throw new Error(`refit-ticket-booths: ${feature} claims nothing in ${source}`);
  return found;
};

const rides = Object.keys(BOOTH_RIDES) as BoothRideId[];
const oldNodes = new Set(rides.map((id) => `stall.${id}`));
if (!layout.entries.some((e) => oldNodes.has(e.id))) throw new Error('refit-ticket-booths: this park has no old stalls; start from one that has');
layout.entries = layout.entries.filter((e) => !oldNodes.has(e.id));

// The paths that led only to the old stalls.
const goes = (edge: Edge): boolean => oldNodes.has(edge.to) || oldNodes.has(edge.from) || edge.route.name === OLD_SHORTCUT;
const gone = [...graph.edges, ...built.desirePaths.edges].filter(goes);
graph.edges = graph.edges.filter((e) => !goes(e));
built.desirePaths.edges = built.desirePaths.edges.filter((e) => !goes(e));
const kept = [...graph.edges, ...built.desirePaths.edges];

// The booths, each at the end of its ride's own path.
const open: Claim[] = [];
for (const id of rides) {
  const ride = layout.entries.find((e) => e.id === id);
  const node = graph.nodes.find((n) => n.id === `stall.${id}`);
  if (!ride || !node) throw new Error(`refit-ticket-booths: no ${id} in ${source}`);
  const centre: Spot = [ride.x, ride.z];
  const entrance: Spot = [ride.entranceX, ride.entranceZ];
  const at = boothSpots(BOOTH_RIDES[id], centre, entrance)[0];
  if (!at) throw new Error(`refit-ticket-booths: no spot for ${id}`);
  const stand = boothStand(at);
  Object.assign(node, { x: stand[0], z: stand[1] });
  const points = boothApproach(BOOTH_RIDES[id], centre, entrance, at);
  const paved = !kept.some((e) => e.paved && pointsOf(e.route).some((p) => far(p, stand) < e.route.width / 2 + PLAYER_RADIUS / 2));
  graph.edges.push({ from: id, to: node.id, paved, route: { name: `approach-${node.id}`, width: BOOTH_PATH_WIDTH, closed: false, points: points as RouteDefinition['points'] } });
  const claims: Claim[] = [
    ...boothClaims(at[0], at[1], BOOTH_FACING, TICKET_BOOTH_BOX),
    { kind: 'walkable', shape: { shape: 'disc', x: stand[0], z: stand[1], radius: PLAYER_RADIUS } },
    ...boothOpenGround(at, points),
  ];
  open.push(...claims);
  claimsOf('stalls')[SECTION[id]] = [SECTION[id], { claims: claims.map((claim, i) => writeClaim(claim, `${id}[${i}]`)) }];
  console.log(`refit-ticket-booths: ${id}'s booth at (${at[0].toFixed(1)}, ${at[1].toFixed(1)}), ${paved ? 'its own paving' : 'on paving already'}`);
}

// What lined the paths that went, and what stood before a booth.
const goneLine = gone.flatMap((e) => pointsOf(e.route));
const keptLine = graph.edges.concat(built.desirePaths.edges).flatMap((e) => pointsOf(e.route));
const near = (line: readonly Spot[], p: Spot): boolean => line.some((q) => far(p, q) < BESIDE);
const inTheWay = (x: number, z: number): boolean => open.some((claim) => shapesOverlap(claim.shape, { shape: 'disc', x, z, radius: 0.28 }));
const idle = (post: Post): boolean => inTheWay(post.x, post.z) || (near(goneLine, [post.x, post.z]) && !near(keptLine, [post.x, post.z]));
const taken: Record<string, Post[]> = { lamps: [], fairyLights: [] };
world.lamps = world.lamps.map((lamp) => (typeof lamp !== 'string' && idle(lamp) ? (taken['lamps']?.push(lamp), 'forgone') : lamp));
for (const run of world.fairyPoles) run.slots = run.slots.map((pole) => (pole && idle(pole) ? (taken['fairyLights']?.push(pole), null) : pole));
// A wall is there for the path it runs along: one left in open grass goes with its path.
let wallsGone = 0;
const wallClaims = claimsOf('walls');
world.walls = world.walls.map((wall, i) => {
  if (!wall) return wall;
  const steps = Array.from({ length: 13 }, (_, i): Spot => [wall.from[0] + ((wall.to[0] - wall.from[0]) * i) / 12, wall.from[1] + ((wall.to[1] - wall.from[1]) * i) / 12]);
  if (steps.some((p) => keptLine.some((q) => far(p, q) < WALL_BESIDE)) || !steps.some((p) => goneLine.some((q) => far(p, q) < WALL_BESIDE))) return wall;
  wallsGone += 1;
  // A run given up keeps its place in both lists, empty.
  const claimed = wallClaims[i];
  if (claimed) claimed[1].claims = [];
  return null;
});
for (const [feature, posts] of Object.entries(taken)) {
  const sections = claimsOf(feature);
  const left = sections.filter(([, c]) => {
    const [, x, z] = c.claims[0] as [number, number, number];
    return !posts.some((p) => far([p.x, p.z], [x, z]) < 0.01);
  });
  if (left.length !== sections.length - posts.length) throw new Error(`refit-ticket-booths: took ${posts.length} from ${feature}, but ${sections.length - left.length} of its claims`);
  sections.splice(0, sections.length, ...left.map(([, c], i): [number, typeof c] => [i, c]));
}

const root = process.cwd();
const manifest = readParksManifest(root);
const line = manifest?.seeds[String(SEED)];
if (!manifest || !line) throw new Error('refit-ticket-booths: parks/manifest.json has no line for seed 5');
const text = checkedInParkText(park);
writeWhole(parkFilePath(root, SEED), text);
writeParksManifest(root, { ...manifest, seeds: { ...manifest.seeds, [String(SEED)]: { ...line, file: parkFileSha(text) } } });
console.log(
  `refit-ticket-booths: took away ${gone.map((e) => e.route.name).join(', ')}, ${wallsGone} walls, ${taken['lamps']?.length} lamps and ${taken['fairyLights']?.length} light poles. Now run validate:parks`,
);
