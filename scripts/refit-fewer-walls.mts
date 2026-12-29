/**
 * **Takes half the loose fences and half the loose stone walls out of the park
 * that ships, and leaves everything else where it is** (Jim, 29 Dec 2026:
 * *"there are too many walls and fences in the park, we could reduce both by
 * 50%"*).
 *
 * The generator plants half as many now (`WALL_SHARE`,
 * `procgen/world/sceneryBuilders.ts`), but solving the seed again would move
 * every building, and saved places are coordinates. So this lifts the ones
 * named here, chosen by eye: a fence goes whole, both its arms.
 *
 * ```
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/refit-fewer-walls.mts
 * pnpm run save:park-answers && pnpm run validate:parks
 * ```
 *
 * On a park they are already gone from it says so and writes nothing; on one
 * where some stand somewhere else it stops, for them to be chosen again.
 */
import { readFileSync } from 'node:fs';

import { checkedInParkText, parkFilePath, parkFileSha, readParksManifest, writeParksManifest, writeWhole } from './lib/checked-in-parks.mjs';

const SEED = 5;

type Spot = readonly [number, number];
interface Run { from: Spot; to: Spot; kind: 'wood' | 'stone'; piece: number }

/** The runs that go: the piece's number, the spot it starts from (a fence's corner), and why. */
const GOING: readonly { kind: Run['kind']; piece: number; at: Spot; why: string }[] = [
  { kind: 'wood', piece: 3, at: [79.7, -30.2], why: "one tall board by itself in the grass beyond the Log Flume's path" },
  { kind: 'wood', piece: 4, at: [2.5, -28.8], why: '2.6 m high beside the way to the hotel, hiding the ferris wheel; the low pair further on stays' },
  { kind: 'wood', piece: 6, at: [-53.5, -65.1], why: 'one of four alike round the back of the castle' },
  { kind: 'wood', piece: 12, at: [-37.1, -78.1], why: 'one of four alike round the back of the castle' },
  { kind: 'wood', piece: 10, at: [-76.4, -13.2], why: "one of three in a row on the reptile house's path" },
  { kind: 'wood', piece: 18, at: [-56.6, -5.8], why: 'the third of them, tight against the bend' },
  { kind: 'wood', piece: 11, at: [-16.1, -16.9], why: '2.6 m high between the fountain and the castle, with a stone wall across the path' },
  { kind: 'wood', piece: 14, at: [-39.8, 49.9], why: '2.6 m high in front of the library' },
  { kind: 'wood', piece: 16, at: [49.3, -7.9], why: "across the planetarium's corner, with nothing planted in it" },
  { kind: 'wood', piece: 24, at: [19.6, 18.4], why: "bare, between the fountain's plaza and the arcade" },
  { kind: 'wood', piece: 26, at: [-9.4, 11.6], why: 'on the way in from the gate, hiding the Spooky House; five walls stood within a few steps here' },
  { kind: 'wood', piece: 27, at: [-45.2, 13.7], why: "bare, between the path and the rollercoaster's grass" },
  { kind: 'stone', piece: 1012, at: [89.5, -46.6], why: "alone past the end of the Log Flume's path" },
  { kind: 'stone', piece: 1015, at: [-5.1, 52.0], why: "across the grass between the library's two paths" },
  { kind: 'stone', piece: 1042, at: [-16.0, 47.0], why: "across the library's front lawn" },
  { kind: 'stone', piece: 1026, at: [-58.8, 70.8], why: 'faces another across the path' },
  { kind: 'stone', piece: 1075, at: [-63.4, -11.8], why: 'beside two fences on one bend' },
  { kind: 'stone', piece: 1076, at: [-38.5, 25.5], why: 'runs along a fence three metres off' },
  { kind: 'stone', piece: 1191, at: [67.4, -34.4], why: 'carries on the line of a fence' },
  { kind: 'stone', piece: 1384, at: [-47.2, 80.8], why: 'one of two bare ones in a row behind the library' },
  { kind: 'stone', piece: 1507, at: [-36.8, 80.0], why: 'the other of them' },
  { kind: 'stone', piece: 1420, at: [-16.7, 6.8], why: 'on the way in from the gate, among four others' },
  { kind: 'stone', piece: 2169, at: [-28.8, 14.8], why: 'three metres from a fence that frames the same bushes' },
  { kind: 'stone', piece: 3291, at: [25.9, 17.1], why: 'in the grass in front of the arcade' },
];
/** A start this near the named one is the same run. */
const SAME_SPOT = 0.5;

const root = process.cwd();
const park = JSON.parse(readFileSync(parkFilePath(root, SEED), 'utf8')) as Record<string, unknown> & {
  features: { world: { walls: (Run | null)[]; claims: [string, [number, { claims: unknown[] }][] | string][] } };
};
const { world } = park.features;
const long = (run: Run): number => Math.hypot(run.to[0] - run.from[0], run.to[1] - run.from[1]);
const count = (): string =>
  (['wood', 'stone'] as const)
    .map((kind) => {
      const runs = world.walls.filter((run) => run?.kind === kind) as Run[];
      return `${kind} ${runs.length} runs, ${runs.reduce((sum, run) => sum + long(run), 0).toFixed(1)} m`;
    })
    .join('; ');

const before = count();
const claims = world.claims.find(([name]) => name === 'walls')?.[1];
if (!Array.isArray(claims) || claims.length !== world.walls.length) throw new Error('refit-fewer-walls: the walls and their claims do not pair up');

const found = GOING.map((going) =>
  world.walls.flatMap((run, i) =>
    run && run.kind === going.kind && run.piece === going.piece && Math.hypot(run.from[0] - going.at[0], run.from[1] - going.at[1]) < SAME_SPOT ? [i] : [],
  ),
);
if (found.every((slots) => slots.length === 0)) {
  console.log(`refit-fewer-walls: none of them stand in this park (${before}); nothing written`);
  process.exit(0);
}
const missing = GOING.filter((_, k) => found[k]!.length === 0);
if (missing.length > 0) {
  throw new Error(`refit-fewer-walls: ${missing.map((m) => `${m.kind} ${m.piece} at (${m.at.join(', ')})`).join('; ')} not found — a park solved since? Choose again.`);
}
// A run's slot stays, empty, and claims no ground: the claims are paired with the runs by place.
for (const slot of found.flat()) {
  world.walls[slot] = null;
  claims[slot]![1].claims = [];
}

const manifest = readParksManifest(root);
const line = manifest?.seeds[String(SEED)];
if (!manifest || !line) throw new Error('refit-fewer-walls: parks/manifest.json has no line for seed 5');
const text = checkedInParkText(park);
writeWhole(parkFilePath(root, SEED), text);
writeParksManifest(root, { ...manifest, seeds: { ...manifest.seeds, [String(SEED)]: { ...line, file: parkFileSha(text) } } });
for (const { kind, piece, at, why } of GOING) console.log(`  gone: ${kind} ${piece} at (${at.join(', ')}) — ${why}`);
console.log(`refit-fewer-walls: ${before} -> ${count()}. Now run save:park-answers and validate:parks`);
