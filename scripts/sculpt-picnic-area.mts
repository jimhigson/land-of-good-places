/**
 * **Sculpts the fireworks picnic area's furniture**, in Sculta (never Blender).
 *
 * ```
 * pnpm run sculpt:picnic-area
 * ```
 *
 * `scripts/sculpt-ferris-kiosk.mts`'s three steps: the shape, from
 * `art/sculta/picnic_area.sculta` with its sizes read from
 * `src/world/fireworks/picnicPlan.ts`, to `src/art/assets/picnicArea.glb`; a
 * review render coloured from `src/art/models/picnicAreaStyles.ts`, each piece
 * moved apart so all of them can be seen; and the `.glb` packed into the module
 * the game imports.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BENCH_HALF_DEPTH, BENCH_OFFSET, BENCH_TOP, TABLE_HALF_DEPTH, TABLE_HALF_LENGTH, TABLE_TOP } from '../src/world/fireworks/picnicPlan.ts';
import { PICNIC_AREA_STYLES } from '../src/art/models/picnicAreaStyles.ts';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';

const sizes: Record<string, number> = {
  HL: TABLE_HALF_LENGTH,
  TD: TABLE_HALF_DEPTH,
  TOP: TABLE_TOP,
  BO: BENCH_OFFSET,
  BD: BENCH_HALF_DEPTH,
  BT: BENCH_TOP,
};
const header = Object.entries(sizes)
  .map(([name, value]) => `${name} = ${value}`)
  .join('\n');
const source = `# Sizes from src/world/fireworks/picnicPlan.ts\n${header}\n\n${readFileSync(resolve(repo, 'art/sculta/picnic_area.sculta'), 'utf8')}`;

const scratch = mkdtempSync(join(tmpdir(), 'picnic-area-'));
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', SCULTA, ...args], { cwd: repo, stdio: 'inherit' });
};

const shapePath = join(scratch, 'shape.sculta');
writeFileSync(shapePath, source);
const glbPath = resolve(repo, 'src/art/assets/picnicArea.glb');
sculta(['eval', '--scene', '--out', glbPath, shapePath]);

/** Where each piece stands in the review picture only. */
const APART: Record<string, string> = {
  table: '0, 0, 0',
  food: `0, 0, ${TABLE_TOP}`,
  lantern: '2.2, 0.6, 0',
  sign: '-2.4, 0.6, 0',
  rockets: '2.1, -1.4, 0',
  rug: '0, -2.6, 0.07',
  basket: '0.7, -2.4, 0.09',
};
const channel = (colour: number, shift: number): string => (((colour >> shift) & 0xff) / 255).toFixed(4);
const paint = Object.entries(PICNIC_AREA_STYLES)
  .map(([part, style]) => `${part} = ${part} | move(${APART[part.split('_')[0] as string]}) | color(${channel(style.colour, 16)}, ${channel(style.colour, 8)}, ${channel(style.colour, 0)})`)
  .join('\n');
const renderPath = join(scratch, 'render.sculta');
writeFileSync(renderPath, `${source}\n\n# Review render only: colours from picnicAreaStyles.ts\n${paint}\n`);
sculta(['render', '--scene', '--view', 'iso', '--size', '1200', '--out', resolve(repo, 'art/renders/picnic-area.png'), renderPath]);

packGlbAsset({
  glbPath,
  modulePath: resolve(repo, 'src/art/assets/picnicAreaGlb.ts'),
  constantName: 'PICNIC_AREA_GLB_BASE64',
  label: 'sculpt:picnic-area',
  budgetBytes: 220 * 1024,
  docLines: [
    '**The fireworks picnic area’s furniture, as authored geometry.** Do not edit — generated.',
    '',
    'Written by `pnpm run sculpt:picnic-area` from `art/sculta/picnic_area.sculta`',
    '(Sculta), with its sizes read from `src/world/fireworks/picnicPlan.ts`.',
    '',
    'Shape only: `src/art/models/picnicAreaStyles.ts` owns the colours and',
    '`src/art/models/picnicArea.ts` builds each piece from this.',
  ],
});
