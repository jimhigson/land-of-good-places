/**
 * **Builds the alien of the Space Ferris Wheel, and its saucer, in Sculta.**
 *
 * ```
 * pnpm run sculpt:space-alien
 * ```
 *
 * `art/sculta/space_alien.sculta` is the source and owns every shape. The `.glb`
 * carries shape only (ASSET_MANIFEST.md): `src/art/models/spaceAlien.ts` paints
 * it and bends its arms. Here: the shapes, a review picture in the game's own
 * colours, and the budgets.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPACE_ALIEN_COLOURS } from '../src/art/models/spaceAlienColours.ts';
import { readGlbParts } from '../src/art/style/glb.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';
/** Of the whole of it as the game puts it together, both hands on. */
const MOST_TRIANGLES = 4000;

const source = resolve(repo, 'art/sculta/space_alien.sculta');
const glb = resolve(repo, 'src/art/assets/spaceAlien.glb');
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', SCULTA, ...args], { cwd: repo, stdio: 'inherit' });
};
sculta(['eval', '--scene', '--strict', '--out', glb, source]);

const channel = (colour: number, shift: number): string => (((colour >> shift) & 0xff) / 255).toFixed(4);
const paint = Object.entries(SPACE_ALIEN_COLOURS).map(([part, colour]) => `${part} = ${part} | color(${channel(colour, 16)}, ${channel(colour, 8)}, ${channel(colour, 0)})`);
const coloured = join(mkdtempSync(join(tmpdir(), 'space-alien-')), 'render.sculta');
writeFileSync(coloured, `${readFileSync(source, 'utf8')}\n${paint.join('\n')}\n`);
sculta(['render', '--scene', '--view', 'quad', '--size', '1024', '--out', resolve(repo, 'art/renders/space-alien.png'), coloured]);

const parts = readGlbParts(new Uint8Array(readFileSync(glb)).buffer);
const names = [...parts.keys()].sort().join();
const wanted = Object.keys(SPACE_ALIEN_COLOURS).sort().join();
let triangles = 0;
for (const [name, { geometry }] of parts) triangles += ((geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3) * (name === 'hand' || name === 'cuff' ? 2 : 1);
console.log(`spaceAlien.glb: ${triangles} triangles, both hands on`);
if (names !== wanted || triangles > MOST_TRIANGLES) {
  console.error(`✗ sculpt-space-alien: the file holds [${names}], the game paints [${wanted}]; at most ${MOST_TRIANGLES} triangles`);
  process.exit(1);
}
holdToBudget(glb);
