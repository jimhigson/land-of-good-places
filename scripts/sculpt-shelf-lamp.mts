/**
 * **Makes the lamp along a library bookcase's top** in Sculta (never
 * Blender): `pnpm run sculpt:shelf-lamp`.
 *
 * Runs `art/sculta/shelf_lamp.sculta` with the sizes of
 * `src/art/models/shelfLampPlan.ts` in front of it, into
 * `src/art/assets/shelfLamp.glb`.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as plan from '../src/art/models/shelfLampPlan.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';
const glbPath = resolve(repo, 'src/art/assets/shelfLamp.glb');
const sizes = { LW: plan.SHELF_LAMP_LENGTH, LO: plan.SHELF_LAMP_OUT, LT: plan.SHELF_LAMP_TOP };
const scriptPath = join(mkdtempSync(join(tmpdir(), 'shelf-lamp-')), 'shelf_lamp.sculta');
writeFileSync(
  scriptPath,
  `${Object.entries(sizes).map(([name, value]) => `${name} = ${value}`).join('\n')}\n\n${readFileSync(resolve(repo, 'art/sculta/shelf_lamp.sculta'), 'utf8')}`,
);
execFileSync('pnpm', ['dlx', SCULTA, 'eval', '--strict', '--scene', '--out', glbPath, scriptPath], { cwd: repo, stdio: 'inherit' });
holdToBudget(glbPath);
