/**
 * **Builds the statue's spotlight in Sculta and packs it.**
 *
 * ```
 * pnpm run sculpt:statue-light
 * ```
 *
 * The sizes come from `src/world/statueLightSize.ts`; the shape is
 * `art/sculta/statue_light.sculta`.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATUE_LIGHT } from '../src/world/statueLightSize.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const glbPath = resolve(repo, 'src/art/assets/statueLight.glb');
const header = `TILT = ${((STATUE_LIGHT.tilt * 180) / Math.PI).toFixed(4)}\nPIVOT = ${STATUE_LIGHT.pivot}\nLENS = ${STATUE_LIGHT.lens}\n`;
const sculta = spawnSync('pnpm', ['dlx', 'sculta-3d@0.4.7', 'eval', '--strict', '--scene', '--out', glbPath, '-'], {
  cwd: repo,
  input: header + readFileSync(resolve(repo, 'art/sculta/statue_light.sculta'), 'utf8'),
  encoding: 'utf8',
});
process.stdout.write(sculta.stdout);
process.stderr.write(sculta.stderr);
if (sculta.status !== 0) process.exit(1);
holdToBudget(glbPath);
