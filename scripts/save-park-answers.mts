/**
 * **`pnpm run save:park-answers`**: works out what every checked-in park is
 * asked once it stands (`src/world/prebuilt/answers.ts`) and saves it in the
 * park's file, with its manifest line's sha. It solves nothing and moves
 * nothing. Run it when `validate:parks` says a saved answer is out of date, and
 * commit `parks/`. `LGP_SEEDS=5` names seeds.
 */
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

import { SUPPORTED_PARK_SEEDS } from '../src/world/prebuilt/parkFileName.ts';
import { parkFilePath } from './lib/checked-in-parks.mjs';
import { saveParkAnswers } from './lib/parkAnswers.mts';

const root = process.cwd();
const asked = (process.env['LGP_SEEDS'] ?? '').split(',').filter(Boolean).map(Number);
const zipped = (seed: number): string => `${(gzipSync(readFileSync(parkFilePath(root, seed)), { level: 9 }).length / 1024).toFixed(1)} KB`;
for (const seed of asked.length > 0 ? asked : SUPPORTED_PARK_SEEDS) {
  const before = zipped(seed);
  const changed = await saveParkAnswers(root, seed);
  console.log(`save:park-answers: seed ${seed}: ${changed.length === 0 ? 'nothing changed' : `saved ${changed.join(', ')}`} (gzipped ${before} -> ${zipped(seed)})`);
}
