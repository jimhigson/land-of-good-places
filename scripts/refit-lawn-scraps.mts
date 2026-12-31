/**
 * **Paves over the scraps of lawn in the park that ships**
 * (`procgen/world/lawnScraps.ts`), as a park solved now has them, and moves
 * nothing. It does not ask what stands on them; `validate:parks` does. Run `save:park-answers` and `validate:parks` after it.
 */
import './headless-canvas.mjs';
import { readFileSync } from 'node:fs';
import { buildHeadlessPark } from './park-harness.mts';
import { lawnScraps } from '../procgen/world/lawnScraps.ts';
import { checkedInParkText, parkFilePath, parkFileSha, readParksManifest, writeParksManifest, writeWhole } from './lib/checked-in-parks.mjs';

const SEED = 5;
buildHeadlessPark();
const { fills, kept, slits } = lawnScraps(() => false);
const root = process.cwd();
const park = JSON.parse(readFileSync(parkFilePath(root, SEED), 'utf8'));
park.features.built.desirePaths.fills = [...(park.features.built.desirePaths.fills ?? []), ...fills];
const text = checkedInParkText(park);
const manifest = readParksManifest(root);
writeWhole(parkFilePath(root, SEED), text);
writeParksManifest(root, { ...manifest, seeds: { ...manifest.seeds, [String(SEED)]: { ...manifest.seeds[String(SEED)], file: parkFileSha(text) } } });
for (const f of fills) console.log(`refit-lawn-scraps: paved ${f.radius.toFixed(2)} m round (${f.x.toFixed(2)}, ${f.z.toFixed(2)})`);
console.log(`refit-lawn-scraps: ${fills.length} paved, ${slits} slit(s) left; the smallest lawn left is ${kept.toFixed(2)} m wide`);
process.exit(0);
