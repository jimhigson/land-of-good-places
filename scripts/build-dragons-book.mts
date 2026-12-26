/**
 * **Builds the dragon's long book, its stand and its story things in Sculta,
 * checks them, and packs them.**
 *
 * ```
 * pnpm run sculpt:dragons-book
 * pnpm run sculpt:dragons-book --render book.png
 * ```
 *
 * The shape is `art/sculta/dragons_book.sculta`; the parts the game asks for
 * are `src/art/models/dragonsBookParts.ts`'s, which owns their colours.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DRAGONS_BOOK_STYLES } from '../src/art/models/dragonsBookParts.ts';
import { readGlbParts } from '../src/art/style/glb.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

const SCULTA = 'sculta-3d@0.4.7';
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const glbPath = resolve(repo, 'src/art/assets/dragonsBook.glb');

const renderAt = process.argv.indexOf('--render');
const args = ['dlx', SCULTA, 'eval', '--strict', '--scene', '--out', glbPath];
if (renderAt >= 0) args.push('--render', resolve(process.argv[renderAt + 1] ?? 'dragons-book.png'), '--view', 'iso', '--size', '900');
args.push(resolve(repo, 'art/sculta/dragons_book.sculta'));
const sculta = spawnSync('pnpm', args, { cwd: repo, encoding: 'utf8' });
process.stdout.write(sculta.stdout);
process.stderr.write(sculta.stderr);
if (sculta.status !== 0) {
  console.error(`\n✗ ${SCULTA} exited ${sculta.status}: the dragon's book was not built.`);
  process.exit(1);
}

const parts = readGlbParts(new Uint8Array(readFileSync(glbPath)).buffer);
const names = [...parts.keys()].sort().join();
const wanted = Object.keys(DRAGONS_BOOK_STYLES).sort().join();
if (names !== wanted) {
  console.error(`\n✗ build-dragons-book: the .glb holds [${names}], the game asks for [${wanted}]`);
  process.exit(1);
}
let triangles = 0;
for (const part of parts.values()) triangles += (part.geometry.index?.count ?? part.geometry.getAttribute('position').count) / 3;
console.log(`${parts.size} parts, ${triangles} triangles`);
holdToBudget(glbPath);
