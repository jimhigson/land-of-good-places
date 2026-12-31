/**
 * **Sculpts the Penguin House's stall and the penguin suit it sells**, in Sculta (never Blender): `pnpm run sculpt:penguin-stall`.
 * `art/sculta/penguin_stall.sculta` and `penguin_suit.sculta` to `src/art/assets/penguinStall.glb` and `penguinSuit.glb`.
 */
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
for (const [source, made] of [['penguin_stall', 'penguinStall'], ['penguin_suit', 'penguinSuit']] as const) {
  const glb = resolve(repo, `src/art/assets/${made}.glb`);
  execFileSync('pnpm', ['dlx', 'sculta-3d@0.4.7', 'eval', '--scene', '--strict', '--out', glb, resolve(repo, `art/sculta/${source}.sculta`)], { cwd: repo, stdio: 'inherit' });
  execFileSync('python3', ['-B', '-c', 'import sys; from glb_quantize import quantize_glb; quantize_glb(sys.argv[1])', glb], { cwd: resolve(repo, 'art/blend'), stdio: 'inherit' });
  holdToBudget(glb);
}
