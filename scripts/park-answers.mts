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
const { world } = buildHeadlessPark();
// Hers is laid by the boot once the world stands (`Game.layNavigationNow`).
const { layHerLatticeNow, playerNavGrid } = await import('../src/world/playerLattice.ts');
const { GARDEN_PLAY_BOUNDARY } = await import('../src/world/boundary.ts');
const garden = () => GARDEN_PLAY_BOUNDARY;
layHerLatticeNow(playerNavGrid({ physics: world.physics, spaceBounds: garden, routeConnectors: () => world.building.connectors.all }), garden);

for (const [key, answer] of notes) {
  // What the game would read back must be what was worked out: JSON turns -0
  // into 0 and NaN into null without a word.
  const { deepStrictEqual } = await import('node:assert');
  deepStrictEqual(JSON.parse(JSON.stringify(answer)), answer, `answer '${key}' does not survive being saved`);
}
const text = JSON.stringify(Object.fromEntries([...notes].sort(([a], [b]) => (a < b ? -1 : 1))));
process.stdout.write(`${ANSWERS_LINE}${text}\n`, () => process.exit(0));
