/**
 * **`pnpm run refit:race-bars` — work out the Rail Race duck bars of a checked-in
 * park again**, by the game's own rule (`simulate.ts`'s `planRaceBars`), without
 * solving the park. For a change to the track or to the rule that leaves the
 * ring where it is. `LGP_SEED` names the park (default: the default seed).
 *
 * Only the bar record of `parks/<seed>.json` changes, the ground its supports
 * claim (they stand where they stood, but fork as the track asks), and the hash
 * of the file in the manifest. `pnpm run validate:parks` says whether the park still stands.
 */
import './headless-canvas.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { PARK_SEED } from '../src/world/parkManifest.ts';
import { writeClaim } from '../procgen/world/parkFileWriter.ts';
import { planPart } from '../src/world/parkPlan.ts';
import { planRaceBars } from '../src/world/railRace/simulate.ts';
import { parkFileSha, readParksManifest } from './lib/checked-in-parks.mjs';
import { stampManifestLine } from './lib/parkFiles.mts';
import { buildHeadlessPark } from './park-harness.mts';

const { world } = await buildHeadlessPark();
const { refusedByLane, laneShift } = planRaceBars(planPart('railRaceBars').plan);
const path = `parks/${PARK_SEED}.json`;
const before = readFileSync(path, 'utf8');
const park = JSON.parse(before);
if (JSON.stringify(park) !== before.trimEnd()) throw new Error(`refit:race-bars: ${path} is not written as the solver writes it`);
const bars = park.features.railRaceBars;
bars.refusedByLane = [...refusedByLane].map(([lane, slots]) => [lane, [...slots].sort((a, b) => a - b)]);
bars.laneShift = laneShift;
const { walkPast, race } = world.railRace.supportClaims;
const claimed = park.features.world.claims.find(([feature]: [string]) => feature === 'railRace');
claimed[1][0][1].claims = [...walkPast, ...race].map((claim, i) => writeClaim(claim, `railRace.claims[${i}]`));
const after = JSON.stringify(park) + before.slice(before.trimEnd().length);
writeFileSync(path, after);
const line = readParksManifest(process.cwd())?.seeds[String(PARK_SEED)];
if (!line) throw new Error(`refit:race-bars: seed ${PARK_SEED} has no line in the manifest`);
stampManifestLine(process.cwd(), PARK_SEED, { ...line, file: parkFileSha(Buffer.from(after)) });
console.log(`refit:race-bars: ${path} ${after === before ? 'was right already' : 'has new duck bars'}`);
