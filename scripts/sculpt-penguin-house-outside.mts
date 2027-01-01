/**
 * **Sculpts the Penguin House's outside**, in Sculta (never Blender): `pnpm run sculpt:penguin-house-outside`.
 *
 * `art/sculta/penguin_house_outside.sculta`, with its sizes from
 * `src/world/penguinHouse/dimensions.ts` and its dome's blocks laid here, to
 * `src/art/assets/penguinHouseOutside.glb`. A review picture too, if a file for it
 * is named: `… outside.png iso`.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { simplifyWithin } from '../src/core/instancedLod.ts';
import { Rng } from '../src/core/mathUtils.ts';
import * as D from '../src/world/penguinHouse/dimensions.ts';
import { holdToBudget } from './lib/modelBudgets.mts';
import { rewriteGlb } from './lib/rewriteGlb.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------- the dome's blocks
/** Courses, up to so high round the dome, radians: the cap is over them. A block's length, metres. */
const [COURSES, HIGHEST, LONG] = [6, 1.22, 1.9];
/** Behind the tunnel there are none: so far to each side of the front, radians, and so high. */
const [TUNNEL_WIDE, TUNNEL_HIGH] = [0.3, 3.4];
const degrees = (radians: number): number => (radians * 180) / Math.PI;
/** The dome's face from its middle, at a height round it. */
const far = (up: number): number => 1 / Math.hypot(Math.cos(up) / D.PENGUIN_DOME_RADIUS, Math.sin(up) / D.PENGUIN_DOME_HEIGHT);
const rng = new Rng(41);
const chance = (): number => rng.range(-1, 1);
const blocks: number[][] = [];
const tall = HIGHEST / COURSES;
for (let course = 0; course < COURSES; course += 1) {
  const [low, up] = [course * tall, (course + 0.5) * tall];
  const many = Math.max(7, Math.round((2 * Math.PI * far(up) * Math.cos(up)) / LONG));
  const shares = Array.from({ length: many }, () => 1 + 0.14 * chance());
  const all = shares.reduce((a, b) => a + b);
  let round = (course * Math.PI) / many;
  for (const share of shares) {
    const wide = (share / all) * 2 * Math.PI;
    const middle = round + wide / 2;
    round += wide;
    const back = 0.03 * chance();
    const askew = 0.7 * chance();
    const fromFront = Math.abs(((middle + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    if (fromFront < TUNNEL_WIDE && far(up) * Math.sin(up) < TUNNEL_HIGH) continue;
    const across = (at: number): number => (far(at) * Math.cos(at) * wide) / 2;
    blocks.push([across(low), across(low + tall), (far(up) * tall) / 2, degrees(up), degrees(middle), far(up) + back, askew]);
  }
}

const sizes: Record<string, number> = {
  DOME_Z: D.PENGUIN_DOME_Z, DOME_R: D.PENGUIN_DOME_RADIUS, DOME_H: D.PENGUIN_DOME_HEIGHT, SKIRT: D.PENGUIN_SKIRT, BASE_R: D.PENGUIN_BASE_RADIUS,
  PORCH_HALF: D.PENGUIN_PORCH_HALF_X, PORCH_H: D.PENGUIN_PORCH_HEIGHT, PORCH_FRONT: D.PENGUIN_PORCH_FRONT_Z,
  DOOR_HALF: D.PENGUIN_DOOR_HALF, DOOR_H: D.PENGUIN_DOOR_HEIGHT, LEAVES_AT: D.PENGUIN_LEAVES_Z,
  CAP_R: far(HIGHEST) * Math.cos(HIGHEST), CAP_Z: far(HIGHEST) * Math.sin(HIGHEST), CAP_TOP: D.PENGUIN_DOME_HEIGHT,
};
const source = `${Object.entries(sizes).map(([name, value]) => `${name} = ${value}`).join('\n')}
BLOCKS = [${blocks.map((block) => `(${block.map((n) => n.toFixed(4)).join(', ')})`).join(', ')}]
${readFileSync(resolve(repo, 'art/sculta/penguin_house_outside.sculta'), 'utf8')}`;
const scratch = mkdtempSync(join(tmpdir(), 'penguin-house-outside-'));
process.on('exit', () => rmSync(scratch, { recursive: true, force: true }));
const path = join(scratch, 'outside.sculta');
const glb = resolve(repo, 'src/art/assets/penguinHouseOutside.glb');
const sculta = (...args: string[]): void => {
  execFileSync('pnpm', ['dlx', 'sculta-3d@0.4.7', ...args], { cwd: repo, stdio: 'inherit' });
};
writeFileSync(path, source);
sculta('eval', '--scene', '--out', glb, path);
if (process.argv[2]) {
  writeFileSync(path, `${source}\noutside = outside | color(0.88, 0.94, 1)\ndoors = doors | color(0.45, 0.74, 0.93)\nfishes = fishes | color(1, 0.7, 0.4)\n`);
  sculta('render', '--scene', '--view', process.argv[3] ?? 'iso', '--size', '1000', '--out', resolve(process.argv[2]), path);
}

// Where blocks run into each other the cut leaves slivers.
const { out } = rewriteGlb(readFileSync(glb), (name, part) => (name === 'outside' ? (simplifyWithin(part, 0.006) ?? part) : part), (name, { full, simple }) => console.log(`  ${name}: ${(full.index?.count ?? 0) / 3} -> ${(simple.index?.count ?? 0) / 3} triangles`));
writeFileSync(glb, out);
execFileSync('python3', ['-B', '-c', 'import sys; from glb_quantize import quantize_glb; quantize_glb(sys.argv[1])', glb], { cwd: resolve(repo, 'art/blend'), stdio: 'inherit' });
holdToBudget(glb);
