/**
 * **Puts the chips stall into a solved park and leaves everything else where it
 * is**, as `add-keeb-house.mts` did the house: a plot on free lawn by the way
 * in from the gate, a few metres of path to it. One tree had to go.
 *
 * ```
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/add-chip-stall.mts parks/5.json
 * pnpm run validate:parks              # before the next line, which solves a refused park again
 * LGP_SEEDS=5 pnpm run build:parks     # stamps the manifest
 * ```
 *
 * Found for the seed 5 park of 27 Dec 2026. After a new solve, look again.
 */
import { readFileSync } from 'node:fs';

import { PLAYER_RADIUS } from '../src/core/constants.ts';
import { boothBoxFor, boothClaims } from '../src/minigames/boothFootprint.ts';
import { CHIP_STAND } from '../src/world/chipStall/dimensions.ts';
import { PARK_MANIFEST } from '../src/world/parkManifest.ts';
import { checkedInParkText, parkFilePath, parkFileSha, readParksManifest, writeParksManifest, writeWhole } from './lib/checked-in-parks.mjs';

const SEED = 5;
const PLOT = 'stall.chips';
/** Back from the bridge, which would stand between her and the camera. */
const AT = { x: 2.2, z: 39.7 };
/** The one tree on the plot. */
const TREE = { x: -2.283, z: 40.683 };
/** Off the way in from the gate, short of the water fight's bridge. The door is added below. */
const PATH: readonly (readonly [number, number])[] = [
  [-1.7, 47.41],
  [3.2, 46.9],
];
const PATH_WIDTH = 2.6;
/** The plots stand their doors this far past their ground (`procgen/world/parkLayout.ts`). */
const DOOR_BEYOND = 0.6;

interface Park {
  features: {
    layout: { entries: { id: string }[] };
    pathGraph: { graph: { nodes: { id: string }[]; edges: { to: string }[] } };
    world: { trees: [number, number][]; bushes: [number, number][]; claims: [string, unknown[]][] };
  };
}

const source = process.argv[2];
if (source === undefined) throw new Error('add-chip-stall: give the park file to add it to');
const park = JSON.parse(readFileSync(source, 'utf8')) as Park & Record<string, unknown>;
const { layout, pathGraph, world } = park.features;
/** Already there: only the ground it claims is said again, for a stall whose size has changed. */
const again = layout.entries.some((e) => e.id === PLOT);
const plot = PARK_MANIFEST.find((e) => e.id === PLOT);
if (!plot) throw new Error('add-chip-stall: the manifest has no chips stall');

// Its window faces the camera, as `cameraFacing` plots do.
const signYaw = Math.PI / 4;
const out = (reach: number): [number, number] => [AT.x + Math.sin(signYaw) * reach, AT.z + Math.cos(signYaw) * reach];
if (!again) {
  const door = out(plot.boundingRadius + DOOR_BEYOND);
  layout.entries.push({ id: PLOT, ...AT, footprint: plot.footprint, boundingRadius: plot.boundingRadius, entranceX: door[0], entranceZ: door[1], signYaw } as { id: string });
  pathGraph.graph.nodes.push({ id: PLOT, kind: 'stall', x: door[0], z: door[1] } as { id: string });
  pathGraph.graph.edges.push({
    from: 'ring',
    to: PLOT,
    paved: true,
    route: { name: `spur-${PLOT}`, width: PATH_WIDTH, closed: false, points: [...PATH, door] },
  } as { to: string });

  const trees = world.trees.length;
  world.trees = world.trees.filter(([x, z]) => Math.hypot(x - TREE.x, z - TREE.z) > 0.01); // flat-ok: the same tree
  if (world.trees.length !== trees - 1) throw new Error('add-chip-stall: the tree on the plot is not where it was');
  const inTheWay = [...world.trees, ...world.bushes].filter(([x, z]) => Math.hypot(x - AT.x, z - AT.z) < plot.boundingRadius + 0.9); // flat-ok: a few metres of lawn, and validate:parks measures the result on the sphere
  if (inTheWay.length > 0) throw new Error(`add-chip-stall: ${inTheWay.length} trees or bushes stand on the plot`);
}

// Claimed as `stallBuilder.ts` claims every stall's: 0 is ground a thing stands on, 2 is ground she stands on.
const stalls = world.claims.find(([feature]) => feature === 'stalls')?.[1];
if (!stalls) throw new Error('add-chip-stall: this park has no claims for its stalls');
const body = boothClaims(AT.x, AT.z, signYaw, boothBoxFor('chips')).map(({ shape }) =>
  shape.shape === 'capsule' ? [0, shape.x1, shape.z1, shape.x2, shape.z2, shape.halfWidth] : shape.shape === 'disc' ? [0, shape.x, shape.z, shape.radius] : [],
);
const claims = [...body, [2, ...out(CHIP_STAND), PLAYER_RADIUS]];
const [standX, standZ] = out(CHIP_STAND);
const mine = again ? (stalls as [number, { claims: number[][] }][]).findIndex(([, one]) => one.claims.some(([kind, x, z]) => kind === 2 && Math.abs(x! - standX) + Math.abs(z! - standZ) < 0.01)) : stalls.length;
if (mine < 0) throw new Error('add-chip-stall: the stall is here, but claims no ground');
stalls[mine] = [again ? (stalls[mine] as [number])[0] : mine, { claims }];

const root = process.cwd();
const manifest = readParksManifest(root);
const line = manifest?.seeds[String(SEED)];
if (!manifest || !line) throw new Error('add-chip-stall: parks/manifest.json has no line for seed 5');
const text = checkedInParkText(park);
writeWhole(parkFilePath(root, SEED), text);
writeParksManifest(root, { ...manifest, seeds: { ...manifest.seeds, [String(SEED)]: { ...line, file: parkFileSha(text) } } });
console.log(`add-chip-stall: at ${AT.x}, ${AT.z}. Now run LGP_SEEDS=5 pnpm run build:parks`);
