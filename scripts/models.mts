/**
 * **`pnpm run models` — what is made out of the exported `.glb` files.**
 *
 * The game fetches a model as the file the Artist exported
 * (`src/core/modelFile.ts`), so most need nothing done. Every `blend:*` ends
 * with this for the ones that do:
 *
 * - `hotel.glb` and `library.glb` are each one authored file and more downloads:
 *   what the park needs, what only the rooms inside need, and of the hotel's
 *   what other rooms borrow (
 *   `hotelKitSplit.ts` and `libraryKitSplit.ts` say which node is which).
 * - `bridgeShell.glb` likewise: the bridge as it is seen across the park, which
 *   the park opens with, and its stones up close, which come after. Each is
 *   given the corners it bends at (`lib/bridgeJoints.mts`).
 * - The figures a face painter needs, which `library.glb` and `storyProps.glb`
 *   carry as node `extras`, are copied into typed constants beside them, so
 *   code imports them and nobody types them.
 *
 * And it holds every model to its budget (`lib/modelBudgets.mts`). Running it
 * twice changes nothing.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isHotelBootPart, isHotelSharedPart } from '../src/art/models/hotelKitSplit.ts';
import { isLibraryBootNode } from '../src/art/models/libraryKitSplit.ts';
import { glbWithCorners } from './lib/bridgeJoints.mts';
import { MODEL_BUDGET_KB, MODEL_DIR, overBudget } from './lib/modelBudgets.mts';
import { glbNodeNames, glbSubset } from './lib/splitGlb.mts';

const path = (name: string): string => join(MODEL_DIR, name);
const failures: string[] = [];

function split(whole: string, keeps: (name: string) => boolean, kept: string, rest: string): void {
  const bytes = new Uint8Array(readFileSync(path(whole)));
  const names = glbNodeNames(bytes);
  const first = names.filter(keeps).length;
  if (first === 0 || first === names.length) {
    failures.push(`${whole}: every node would be in one half`);
    return;
  }
  writeFileSync(path(kept), glbSubset(bytes, keeps));
  writeFileSync(path(rest), glbSubset(bytes, (name) => !keeps(name)));
  console.log(`${whole}: ${first} parts to ${kept}, ${names.length - first} to ${rest}`);
}

split('hotel.glb', isHotelBootPart, 'hotelOutside.glb', 'hotelInside.glb');
split('hotelInside.glb', isHotelSharedPart, 'hotelShared.glb', 'hotelInside.glb');
split('library.glb', isLibraryBootNode, 'libraryBuilding.glb', 'libraryRoom.glb');
split('bridgeShell.glb', (name) => name === 'bridge-far', 'bridgeFar.glb', 'bridgeNear.glb');
for (const name of ['bridgeFar.glb', 'bridgeNear.glb']) writeFileSync(path(name), glbWithCorners(new Uint8Array(readFileSync(path(name)))));

const FIGURES = ['face_eyes_uv', 'face_window_m', 'face_rim_uv'] as const;

/** Rewrites the table in `module`, which holds its own types and comments, from the file's extras. */
function faces(glb: string, module: string): void {
  const bytes = readFileSync(path(glb));
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8')) as {
    nodes?: { name?: string; extras?: Record<string, unknown> }[];
  };
  const faced = (json.nodes ?? [])
    .filter((node) => node.name !== undefined && node.extras !== undefined && 'face_eyes_uv' in node.extras)
    .map((node) => [node.name as string, node.extras as Record<string, unknown>] as const)
    .sort(([a], [b]) => a.localeCompare(b));
  if (faced.length === 0) {
    failures.push(`${glb}: no node carries face_eyes_uv — was it exported with extras?`);
    return;
  }
  const rows = faced.map(([name, extras]) => {
    const fields = FIGURES.filter((key) => key in extras).map((key) => `${key}: ${JSON.stringify(extras[key]).replace(/,/g, ', ')}`);
    return `  '${name}': { ${fields.join(', ')} },`;
  });
  const text = readFileSync(path(module), 'utf8');
  const table = /Readonly<Record<[^,]*, (\w+)>> = \{\n[\s\S]*?\n\};/;
  if (!table.test(text)) {
    failures.push(`${module}: found no table to rewrite`);
    return;
  }
  writeFileSync(path(module), text.replace(table, (_all, type: string) => `Readonly<Record<${faced.map(([name]) => `'${name}'`).join(' | ')}, ${type}>> = {\n${rows.join('\n')}\n};`));
  console.log(`${module}: ${faced.map(([name]) => name).join(', ')}`);
}

faces('library.glb', 'libraryFaceFigures.ts');
faces('storyProps.glb', 'storyFaceFigures.ts');

for (const name of Object.keys(MODEL_BUDGET_KB)) {
  const wrong = overBudget(name, readFileSync(path(name)).length);
  if (wrong) failures.push(wrong);
}
if (failures.length > 0) {
  for (const failure of failures) console.error(`✗ ${failure}`);
  process.exit(1);
}
console.log(`models: ${Object.keys(MODEL_BUDGET_KB).length} files, each within its budget`);
