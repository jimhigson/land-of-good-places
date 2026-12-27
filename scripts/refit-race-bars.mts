/**
 * **`pnpm run refit:race-bars` — work out the Rail Race duck bars of a checked-in
 * park again**, by the game's own rule (`simulate.ts`'s `planRaceBars`), without
 * solving the park. For a change to the track or to the rule that leaves the
 * ring where it is. `LGP_SEED` names the park (default: the default seed).
 *
 * Only the bar record of `parks/<seed>.json` changes, and the hash of it in the
 * manifest. `pnpm run validate:parks` says whether the park still stands.
 */
import './headless-canvas.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { PARK_SEED } from '../src/world/parkManifest.ts';
import { planPart } from '../src/world/parkPlan.ts';
import { planRaceBars } from '../src/world/railRace/simulate.ts';
import { parkFileSha, readParksManifest } from './lib/checked-in-parks.mjs';
import { stampManifestLine } from './lib/parkFiles.mts';
import { buildHeadlessPark } from './park-harness.mts';

await buildHeadlessPark();
const { refusedByLane, laneShift } = planRaceBars(planPart('railRaceBars').plan);
const record = JSON.stringify([...refusedByLane].map(([lane, slots]) => [lane, [...slots].sort((a, b) => a - b)]));
const path = `parks/${PARK_SEED}.json`;
const before = readFileSync(path, 'utf8');
const found = /("railRaceBars":\{[^{}]*?"refusedByLane":)(\[.*?\]\]\])(,"laneShift":)(\d+)/;
if (!found.test(before)) throw new Error(`refit:race-bars: no duck bar record in ${path}`);
const after = before.replace(found, (_all, head: string, _old: string, mid: string) => `${head}${record}${mid}${laneShift}`);
JSON.parse(after);
writeFileSync(path, after);
const line = readParksManifest(process.cwd())?.seeds[String(PARK_SEED)];
if (!line) throw new Error(`refit:race-bars: seed ${PARK_SEED} has no line in the manifest`);
stampManifestLine(process.cwd(), PARK_SEED, { ...line, file: parkFileSha(Buffer.from(after)) });
console.log(`refit:race-bars: ${path} ${after === before ? 'was right already' : 'has new duck bars'}`);
