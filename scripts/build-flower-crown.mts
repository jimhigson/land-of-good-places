/**
 * **Builds the Flower Crown in Sculta, checks it, and packs it.**
 *
 * ```
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/build-flower-crown.mts
 * node … scripts/build-flower-crown.mts --render crown.png   # and a Sculta render, in its tag colours
 * ```
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlbParts } from '../src/art/style/glb.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

/** The one Sculta this project uses. */
const SCULTA = 'sculta-3d@0.4.7';
/** What `check:triangle-budget` allows it on the shop shelf, 362 pixels across. */
const MOST_TRIANGLES = 1250;

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const glbPath = resolve(repo, 'src/art/assets/flowerCrown.glb');
const renderAt = process.argv.indexOf('--render');
const renderPath = renderAt >= 0 ? process.argv[renderAt + 1] : undefined;

const args = ['dlx', SCULTA, 'eval', '--strict', '--scene', '--out', glbPath];
if (renderPath) args.push('--render', resolve(renderPath), '--view', 'quad', '--size', '900');
args.push(resolve(repo, 'art/sculta/flower_crown.sculta'));
const sculta = spawnSync('pnpm', args, { cwd: repo, encoding: 'utf8' });
process.stdout.write(sculta.stdout);
process.stderr.write(sculta.stderr);
if (sculta.status !== 0) {
  console.error(`\n✗ ${SCULTA} exited ${sculta.status}: the crown was not built.`);
  process.exit(1);
}

const parts = readGlbParts(new Uint8Array(readFileSync(glbPath)).buffer);
const crown = parts.get('crown')?.geometry;
const failures: string[] = [];
if (!crown || parts.size !== 1) failures.push(`the .glb holds [${[...parts.keys()].join(', ')}], the game asks for one part, crown`);
else {
  const triangles = (crown.getIndex()?.count ?? crown.getAttribute('position').count) / 3;
  console.log(`  the crown as built: ${triangles} triangles, ${crown.getAttribute('position').count} corners`);
  if (triangles > MOST_TRIANGLES) failures.push(`${triangles} triangles; it may have ${MOST_TRIANGLES}`);
  if (!crown.getAttribute('color')) failures.push('it has no paint, so the game cannot tell a petal from a leaf');
}
if (failures.length > 0) {
  console.error(`\n✗ build-flower-crown: not packed:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}

holdToBudget(glbPath);
