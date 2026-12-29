/**
 * **Builds her glasses in Sculta and packs them**, made for the kid's own head.
 *
 * ```
 * pnpm run sculpt:glasses
 * pnpm run sculpt:glasses --render glasses.png   # and a Sculta studio render
 * ```
 *
 * Runs the pinned Sculta on the head's numbers (`export-glasses-fit.mts` has just
 * written them) and packs `src/art/assets/glasses.glb`: each pair's rim, bridge and
 * arms as its one frame, and the front of its lenses. How they sit on her is
 * `check:glasses-fit`'s to prove, on the file the game ships.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLASSES_CONSTANTS_FILE } from './lib/glassesFit.mts';
import { oneMeshEach } from './lib/oneMeshEach.mts';

/** The one Sculta this project uses. */
const SCULTA = 'sculta-3d@0.4.7';

const repo = fileURLToPath(new URL('..', import.meta.url));
const glbPath = resolve(repo, 'src/art/assets/glasses.glb');
const renderAt = process.argv.indexOf('--render');
const renderPath = renderAt >= 0 ? process.argv[renderAt + 1] : undefined;

const constants = readFileSync(GLASSES_CONSTANTS_FILE, 'utf8');

const args = ['dlx', SCULTA, 'eval', '--strict', '--scene', '--out', glbPath];
if (renderPath) args.push('--render', resolve(renderPath), '--view', 'quad', '--size', '900');
args.push('-');
const sculta = spawnSync('pnpm', args, { cwd: repo, input: constants + readFileSync(resolve(repo, 'art/sculta/glasses.sculta'), 'utf8'), encoding: 'utf8' });
process.stdout.write(sculta.stdout);
process.stderr.write(sculta.stderr);
if (sculta.status !== 0) {
  console.error(`\n✗ ${SCULTA} exited ${sculta.status}: the glasses were not built.`);
  process.exit(1);
}

// A lens is seen through, so it is one surface: the front of what Sculta made solid.
const packed = oneMeshEach(
  readFileSync(glbPath),
  (name) => name.replace(/_(frame|lens).*$/, '.$1'),
  (name, facing) => name.endsWith('.lens') && facing.z < 0.5,
);
writeFileSync(glbPath, packed);
