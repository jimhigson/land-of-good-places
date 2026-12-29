/**
 * **Moves the ferris wheel's booth out to its gate in the park that ships, takes
 * away the paths that led only to where the ride used to set her down, and
 * leaves everything else where it is.**
 *
 * Solving seed 5 again would move every building, and saved places are
 * coordinates. So this lays what `procgen/world/paths.ts` now lays for the
 * wheel, and takes the lamps, light poles and walls that lined only the paving
 * that went, as `refit-ticket-booths.mts` did.
 *
 * ```
 * git show 2ee0bfda4:parks/5.json > /tmp/park-5.json   # a park 5 from before the gate
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/refit-ferris-gate.mts /tmp/park-5.json
 * pnpm run save:park-answers && pnpm run validate:parks
 * LGP_SEEDS=5 pnpm run build:parks                     # stamps the manifest
 * ```
 */
import { readFileSync } from 'node:fs';

import type { Claim } from '../src/boot/groundClaims.ts';
import { PLAYER_RADIUS } from '../src/core/constants.ts';
import { boothClaims, FERRIS_KIOSK_BOOTH_BOX } from '../src/minigames/boothFootprint.ts';
import { FERRIS_APPROACH_WIDTH, ferrisApproach, ferrisGroundPoint } from '../src/minigames/ferrisWheel/approach.ts';
import { FERRIS_KIOSK_STAND, ferrisExitSpot, ferrisGateFacing, ferrisKioskSide, ferrisKioskSpot } from '../src/minigames/ferrisWheel/wheelPlan.ts';
import { curvePoints, pathDivisions, routeCurve, type RouteDefinition } from '../src/world/paths.ts';
import { checkedInParkText, parkFilePath, parkFileSha, readParksManifest, writeParksManifest, writeWhole } from './lib/checked-in-parks.mjs';
import { writeClaim } from '../procgen/world/parkFileWriter.ts';

const SEED = 5;
const STALL = 'stall.spaceFerrisWheel';
const EXIT = 'exit-ferrisWheel';
/** The way in from the street on the castle's side, which used to end at the old kiosk: where it leaves the street, and its new line. */
const FROM_THE_STREET = { name: 'desire-11', x: 5.12, z: -33.55 };
/** The stalls' section of the claims that is the wheel's: its place in `STALL_PLACEMENTS`. */
const SECTION = 2;
/** A lamp or a light pole within this of a path is that path's, and a wall within this; and of a path that stays, stays. */
const BESIDE = 3.5;
const WALL_BESIDE = 5.8;

type Spot = readonly [number, number];
interface Post { x: number; z: number }
interface Edge { from: string; to: string; paved: boolean; route: RouteDefinition }
interface Park {
  features: {
    layout: { entries: { id: string; x: number; z: number; entranceX: number; entranceZ: number }[] };
    pathGraph: { graph: { nodes: { id: string; x: number; z: number }[]; edges: Edge[] } };
    built: { ferrisExit?: unknown; desirePaths: { edges: Edge[] } };
    world: {
      walls: ({ from: Spot; to: Spot } | null)[];
      lamps: (Post | string)[];
      fairyPoles: { slots: (Post | null)[] }[];
      claims: [string, [number, { claims: unknown[] }][] | string][];
    };
  };
}

const source = process.argv[2];
if (source === undefined) throw new Error('refit-ferris-gate: give the park file to refit');
const park = JSON.parse(readFileSync(source, 'utf8')) as Park & Record<string, unknown>;
const { layout, pathGraph, built, world } = park.features;
const { graph } = pathGraph;
if (built.ferrisExit === undefined) throw new Error('refit-ferris-gate: this park has its gate already; start from one that has not');
delete built.ferrisExit;

const far = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]); // flat-ok: a few metres of lawn, and validate:parks measures the result on the sphere
const lineOf = (route: RouteDefinition): Spot[] => {
  const curve = routeCurve(route);
  return curvePoints(curve, pathDivisions(curve)).map((p) => [p.x, p.z]);
};
const claimsOf = (feature: string): [number, { claims: unknown[] }][] => {
  const found = world.claims.find(([name]) => name === feature)?.[1];
  if (!Array.isArray(found)) throw new Error(`refit-ferris-gate: ${feature} claims nothing in ${source}`);
  return found;
};

const wheel = layout.entries.find((e) => e.id === 'ferrisWheel');
const stand = graph.nodes.find((n) => n.id === STALL);
const exit = graph.nodes.find((n) => n.id === EXIT);
if (!wheel || !stand || !exit) throw new Error(`refit-ferris-gate: no wheel, booth or exit in ${source}`);
const centre: Spot = [wheel.x, wheel.z];
const entrance: Spot = [wheel.entranceX, wheel.entranceZ];
const side = ferrisKioskSide(centre, entrance);
const facing = ferrisGateFacing(centre, entrance);
const booth = ferrisGroundPoint(centre, entrance, ...ferrisKioskSpot(side));
const served: Spot = [booth[0] + Math.sin(facing) * FERRIS_KIOSK_STAND, booth[1] + Math.cos(facing) * FERRIS_KIOSK_STAND];
const out = ferrisGroundPoint(centre, entrance, ...ferrisExitSpot(side));
const was = { stand: { ...stand }, exit: { ...exit } };
Object.assign(stand, { x: served[0], z: served[1] });
Object.assign(exit, { x: out[0], z: out[1] });

/** Every path that has to do with the booth or the exit is laid again, or goes. */
const all = [...graph.edges, ...built.desirePaths.edges];
const before = all.filter((e) => e.paved).flatMap((e) => lineOf(e.route));
const [stop] = ferrisApproach(centre, entrance).route;
const routeOf = (edge: Edge): RouteDefinition | null => {
  const again = (points: RouteDefinition['points'], width = edge.route.width): RouteDefinition => ({ name: edge.route.name, width, closed: false, points });
  switch (edge.route.name) {
    case 'approach-ferrisWheel':
      return again([entrance, stop!], FERRIS_APPROACH_WIDTH);
    case `spur-${STALL}`:
      return again([entrance, served]);
    case `spur-${EXIT}`:
      edge.from = 'ferrisWheel';
      edge.paved = false;
      return again([entrance, out]);
    case `connector-${STALL}-${EXIT}`:
      return null;
    case FROM_THE_STREET.name:
      return again([[FROM_THE_STREET.x, FROM_THE_STREET.z], [stop![0], FROM_THE_STREET.z]]);
    default:
      if ([edge.from, edge.to].some((id) => id === STALL || id === EXIT)) throw new Error(`refit-ferris-gate: ${edge.route.name} is a path nobody has thought about`);
      return edge.route;
  }
};
const relaid = (edges: Edge[]): Edge[] =>
  edges.flatMap((edge) => {
    const route = routeOf(edge);
    return route ? [Object.assign(edge, { route })] : [];
  });
graph.edges = relaid(graph.edges);
built.desirePaths.edges = relaid(built.desirePaths.edges);
const after = [...graph.edges, ...built.desirePaths.edges].filter((e) => e.paved).flatMap((e) => lineOf(e.route));

const claims: Claim[] = [
  ...boothClaims(booth[0], booth[1], facing, FERRIS_KIOSK_BOOTH_BOX),
  { kind: 'walkable', shape: { shape: 'disc', x: served[0], z: served[1], radius: PLAYER_RADIUS } },
];
claimsOf('stalls')[SECTION] = [SECTION, { claims: claims.map((claim, i) => writeClaim(claim, `spaceFerrisWheel[${i}]`)) }];

// What lined the paving that went, and lines none that is there now.
const near = (line: readonly Spot[], p: Spot, reach: number): boolean => line.some((q) => far(p, q) < reach);
const idle = (post: Post): boolean => near(before, [post.x, post.z], BESIDE) && !near(after, [post.x, post.z], BESIDE);
const inTheWay = (post: Post): boolean => near(after, [post.x, post.z], 1.6);
const taken: Record<string, Post[]> = { lamps: [], fairyLights: [] };
const goes = (post: Post): boolean => idle(post) || (inTheWay(post) && !near(before, [post.x, post.z], 1.6));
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
  if (left.length !== sections.length - posts.length) throw new Error(`refit-ferris-gate: took ${posts.length} from ${feature}, but ${sections.length - left.length} of its claims`);
  sections.splice(0, sections.length, ...left.map(([, c], i): [number, typeof c] => [i, c]));
}

const root = process.cwd();
const manifest = readParksManifest(root);
const line = manifest?.seeds[String(SEED)];
if (!manifest || !line) throw new Error('refit-ferris-gate: parks/manifest.json has no line for seed 5');
const text = checkedInParkText(park);
writeWhole(parkFilePath(root, SEED), text);
writeParksManifest(root, { ...manifest, seeds: { ...manifest.seeds, [String(SEED)]: { ...line, file: parkFileSha(text) } } });
const at = (p: { x: number; z: number }): string => `(${p.x.toFixed(2)}, ${p.z.toFixed(2)})`;
const spots = (posts: readonly Post[]): string => posts.map(at).join(' ') || 'none';
console.log(
  `refit-ferris-gate: booth at ${at({ x: booth[0], z: booth[1] })}; served ${at(was.stand)} -> ${at(stand)}; put down ${at(was.exit)} -> ${at(exit)}\n` +
    `  gone: lamps ${spots(taken['lamps']!)}; light poles ${spots(taken['fairyLights']!)}; walls ${spots(walls.map(([x, z]) => ({ x, z })))}. Now run validate:parks`,
);
