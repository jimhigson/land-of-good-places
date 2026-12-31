/**
 * **Builds the paths' kerb stones in Sculta, checks them, and packs them.**
 *
 * ```
 * pnpm run sculpt:kerb-stones
 * pnpm run sculpt:kerb-stones --render stones.png
 * ```
 *
 * The sizes come from `src/world/kerbSize.ts`; the shape is
 * `art/sculta/kerb_stones.sculta`. What is checked is the `.glb` it wrote: the
 * three stones the game asks for, each inside the space the game lays it in.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGlbParts } from '../src/art/style/glb.ts';
import * as size from '../src/world/kerbSize.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

const SCULTA = 'sculta-3d@0.4.7';
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const glbPath = resolve(repo, 'src/art/assets/kerbStones.glb');

const constants = { LONG: size.KERB_STONE, WIDTH: size.KERB_WIDTH, TOP: size.KERB_TOP, BASE: size.KERB_BASE, UNDER: size.KERB_UNDER_PAVING };
const header = Object.entries(constants).map(([name, value]) => `${name} = ${value}`).join('\n');

const renderAt = process.argv.indexOf('--render');
const args = ['dlx', SCULTA, 'eval', '--strict', '--scene', '--smooth', '40', '--out', glbPath];
if (renderAt >= 0) args.push('--render', resolve(process.argv[renderAt + 1] ?? 'kerb-stones.png'), '--view', 'iso', '--size', '900');
args.push('-');
const sculta = spawnSync('pnpm', args, {
  cwd: repo,
  input: `${header}\n${readFileSync(resolve(repo, 'art/sculta/kerb_stones.sculta'), 'utf8')}`,
  encoding: 'utf8',
});
process.stdout.write(sculta.stdout);
process.stderr.write(sculta.stderr);
if (sculta.status !== 0) {
  console.error(`\n✗ ${SCULTA} exited ${sculta.status}: the stones were not built.`);
  process.exit(1);
}

const parts = readGlbParts(new Uint8Array(readFileSync(glbPath)).buffer);
const failures: string[] = [];
const names = [...parts.keys()].sort().join();
if (names !== 'stone_a,stone_b,stone_c') failures.push(`the .glb holds [${names}], the game asks for [stone_a,stone_b,stone_c]`);
for (const [name, { geometry, position }] of parts) {
  geometry.translate(position.x, position.y, position.z);
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const triangles = (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
  console.log(`${name}: ${triangles} triangles, ${min.toArray().map((v) => v.toFixed(3))} to ${max.toArray().map((v) => v.toFixed(3))}`);
  const near = (got: number, want: number, by: number): boolean => Math.abs(got - want) <= by;
  if (!near(min.x, 0, 1e-4) || !near(max.x, size.KERB_STONE, 1e-4)) failures.push(`${name} does not run from 0 to ${size.KERB_STONE} along`);
  if (!near(min.z, -size.KERB_UNDER_PAVING, 1e-4) || !near(max.z, size.KERB_WIDTH, 1e-4)) failures.push(`${name} does not lie from the paving's edge out to ${size.KERB_WIDTH}`);
  if (!near(min.y, -size.KERB_BASE, 1e-4) || !near(max.y, size.KERB_TOP, 0.015)) failures.push(`${name} does not stand from -${size.KERB_BASE} to about ${size.KERB_TOP}`);
  if (triangles > 80) failures.push(`${name} has ${triangles} triangles, more than 80`);
}
if (failures.length > 0) {
  console.error(`\n✗ build-kerb-stones: not packed:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}

holdToBudget(glbPath);
