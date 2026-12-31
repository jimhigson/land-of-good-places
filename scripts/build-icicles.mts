/** Builds `art/sculta/icicles.sculta` into the model the game hangs (`src/world/icicles.ts`): `pnpm run sculpt:icicles`. */
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const glbPath = resolve(repo, 'src/art/assets/icicles.glb');
const sculta = spawnSync('pnpm', ['dlx', 'sculta-3d@0.4.7', 'eval', '--strict', '--scene', '--out', glbPath, 'art/sculta/icicles.sculta'], { cwd: repo, stdio: 'inherit' });
if (sculta.status !== 0) process.exit(1);
holdToBudget(glbPath);
