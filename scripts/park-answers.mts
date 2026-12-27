/**
 * Builds one park with every saved answer computed, and prints them
 * (`scripts/lib/parkAnswers.mts` runs it; `src/world/prebuilt/answers.ts` says
 * what they are). The park is `LGP_PARK_FILE`'s.
 */
import './headless-canvas.mjs';
import type { Json } from '../src/world/prebuilt/plainData.ts';
import { ANSWERS_LINE } from './lib/parkAnswers.mts';

const notes = new Map<string, Json>();
(globalThis as { __LGP_PARK_ANSWERS__?: Map<string, Json> }).__LGP_PARK_ANSWERS__ = notes;

const { buildHeadlessPark } = await import('./park-harness.mts');
buildHeadlessPark();

for (const [key, answer] of notes) {
  // What the game would read back must be what was worked out: JSON turns -0
  // into 0 and NaN into null without a word.
  const { deepStrictEqual } = await import('node:assert');
  deepStrictEqual(JSON.parse(JSON.stringify(answer)), answer, `answer '${key}' does not survive being saved`);
}
console.log(ANSWERS_LINE + JSON.stringify(Object.fromEntries([...notes].sort(([a], [b]) => (a < b ? -1 : 1)))));
process.exit(0);
