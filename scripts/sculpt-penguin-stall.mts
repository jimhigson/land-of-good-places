/**
 * **Sculpts the Penguin House's stall**, in Sculta (never Blender): `pnpm run sculpt:penguin-stall`.
 * `art/sculta/penguin_stall.sculta` to `src/art/assets/penguinStall.glb`. With a path, a picture of it there as well.
 */
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(repo, 'art/sculta/penguin_stall.sculta');
const glb = resolve(repo, 'src/art/assets/penguinStall.glb');
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', 'sculta-3d@0.4.7', ...args], { cwd: repo, stdio: 'inherit' });
};
sculta(['eval', '--scene', '--strict', '--out', glb, source]);
if (process.argv[2]) sculta(['render', '--scene', '--view', process.argv[3] ?? 'iso', '--size', '900', '--out', resolve(process.argv[2]), source]);
execFileSync('python3', ['-B', '-c', 'import sys; from glb_quantize import quantize_glb; quantize_glb(sys.argv[1])', glb], { cwd: resolve(repo, 'art/blend'), stdio: 'inherit' });
holdToBudget(glb);
