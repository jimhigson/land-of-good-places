/**
 * **Builds what the space wheel's cars have in common**, the boosters under them
 * and the bench inside, in Sculta
 * (`pnpm dlx sculta-3d@0.4.7`), from `art/sculta/ferris_car_parts.sculta`:
 *
 * ```
 * pnpm run sculpt:ferris-car-parts
 * ```
 *
 * writes `src/art/assets/ferrisCarParts.glb`, shape only, holds it to its budget
 * and draws `art/renders/ferris-car-parts.png`.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(repo, 'art/sculta/ferris_car_parts.sculta');
const glb = resolve(repo, 'src/art/assets/ferrisCarParts.glb');
const sculta = (...args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', 'sculta-3d@0.4.7', ...args], { cwd: repo, stdio: 'inherit' });
};
sculta('eval', '--strict', '--scene', '--out', glb, source);
// The picture is of the near one alone: the two stand in one place.
const near = join(mkdtempSync(join(tmpdir(), 'ferris-car-parts-')), 'near.sculta');
writeFileSync(near, readFileSync(source, 'utf8').replace(/^(booster|bench)_\w+_far.*$/gm, ''));
sculta('render', '--scene', '--view', 'quad', '--size', '768', '--out', resolve(repo, 'art/renders/ferris-car-parts.png'), near);
holdToBudget(glb);
