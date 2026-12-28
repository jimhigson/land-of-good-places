/**
 * **Makes the phone she takes selfies with** in Sculta (never Blender):
 * `pnpm run sculpt:selfie-phone`.
 *
 * Runs `art/sculta/selfie_phone.sculta` with the sizes of
 * `src/art/models/selfiePhonePlan.ts` in front of it, into
 * `src/art/assets/selfiePhone.glb`.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as plan from '../src/art/models/selfiePhonePlan.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';
const glbPath = resolve(repo, 'src/art/assets/selfiePhone.glb');
const sizes = { PW: plan.PHONE_WIDTH, PH: plan.PHONE_HEIGHT, PT: plan.PHONE_THICK, PD: plan.PHONE_LENS_DOWN };
const scriptPath = join(mkdtempSync(join(tmpdir(), 'selfie-phone-')), 'selfie_phone.sculta');
writeFileSync(
  scriptPath,
  `${Object.entries(sizes).map(([name, value]) => `${name} = ${value}`).join('\n')}\n\n${readFileSync(resolve(repo, 'art/sculta/selfie_phone.sculta'), 'utf8')}`,
);
execFileSync('pnpm', ['dlx', SCULTA, 'eval', '--strict', '--scene', '--out', glbPath, scriptPath], { cwd: repo, stdio: 'inherit' });
holdToBudget(glbPath);
