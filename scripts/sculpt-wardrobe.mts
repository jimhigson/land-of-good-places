/**
 * **Makes her walk-in wardrobe** in Sculta (never Blender): its case, a door
 * and the hangers with a shirt on. `pnpm run sculpt:wardrobe`, or with
 * `--render out.png` for a picture of the parts as well.
 *
 * Runs `art/sculta/wardrobe.sculta` with the sizes of
 * `src/art/models/wardrobePlan.ts` and `layout.ts`'s `SUITE_WARDROBE` in front
 * of it, into `src/art/assets/wardrobe.glb`.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as plan from '../src/art/models/wardrobePlan.ts';
import { readGlbParts } from '../src/art/style/glb.ts';
import { SUITE_WARDROBE as stands, SUITE_WARDROBE_DOOR_REACH } from '../src/world/hotel/layout.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';
const glbPath = resolve(repo, 'src/art/assets/wardrobe.glb');
const { HUNG_SHIRT_WIDE: SHIRT_WIDE, ...rest } = plan;
const sizes: Record<string, number | readonly number[]> = {
  W: stands.width,
  D: stands.depth,
  H: stands.height,
  PANEL: stands.panel,
  DOOR: stands.door,
  DOOR_LONG: SUITE_WARDROBE_DOOR_REACH - plan.DOOR_GAP,
  SHIRT_WIDE,
  ...rest,
};
const written = (value: number | readonly number[]): string => (typeof value === 'number' ? String(value) : `[${value.join(', ')}]`);
const scriptPath = join(mkdtempSync(join(tmpdir(), 'wardrobe-')), 'wardrobe.sculta');
writeFileSync(
  scriptPath,
  `${Object.entries(sizes).map(([name, value]) => `${name} = ${written(value)}`).join('\n')}\n\n${readFileSync(resolve(repo, 'art/sculta/wardrobe.sculta'), 'utf8')}`,
);
const renderAt = process.argv.indexOf('--render');
const render = renderAt < 0 ? [] : ['--render', resolve(process.argv[renderAt + 1]!), '--size', '1000'];
execFileSync('pnpm', ['dlx', SCULTA, 'eval', '--strict', '--scene', ...render, '--out', glbPath, scriptPath], { cwd: repo, stdio: 'inherit' });
for (const [name, { geometry }] of readGlbParts(new Uint8Array(readFileSync(glbPath)).buffer)) {
  console.log(`  ${name}: ${(geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3} triangles`);
}
holdToBudget(glbPath);
