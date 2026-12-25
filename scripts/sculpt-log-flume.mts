/**
 * **Sculpts the log flume's pieces**, in Sculta (never Blender).
 *
 * ```
 * pnpm run sculpt:log-flume
 * ```
 *
 * `art/sculta/log_flume.sculta` with its sizes read from
 * `src/world/flume/dimensions.ts`, to `src/art/assets/logFlume.glb`; a review
 * render in the game's own colours (`src/world/flume/kitStyles.ts`), the pieces
 * moved apart; and the `.glb` packed into the module the flume imports.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KID_HIP_HEIGHT } from '../src/art/models/kid.ts';
import * as D from '../src/world/flume/dimensions.ts';
import { FLUME_COLOURS } from '../src/world/flume/kitStyles.ts';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';

const sizes: Record<string, number> = {
  HALF: D.FLUME_CHANNEL_HALF,
  WALL: D.FLUME_WALL,
  RIB: D.FLUME_RIB,
  FLOOR: D.FLUME_FLOOR,
  THICK: D.FLUME_FLOOR_THICK,
  RIM: D.FLUME_RIM,
  BAY: D.FLUME_BAY,
  HW: D.FLUME_LOG_HALF_WIDTH,
  HL: D.FLUME_LOG_HALF_LENGTH,
  DRAUGHT: D.FLUME_LOG_DRAUGHT,
  SIDE: D.FLUME_LOG_SIDE,
  FEET: D.FLUME_FEET,
  HIP: KID_HIP_HEIGHT,
  ROW0: D.FLUME_ROWS[0],
  ROW1: D.FLUME_ROWS[1],
  POST: D.FLUME_POST,
};
const header = Object.entries(sizes)
  .map(([name, value]) => `${name} = ${value}`)
  .join('\n');
const source = `# Sizes from src/world/flume/dimensions.ts\n${header}\n\n${readFileSync(resolve(repo, 'art/sculta/log_flume.sculta'), 'utf8')}`;

const scratch = mkdtempSync(join(tmpdir(), 'log-flume-'));
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', SCULTA, ...args], { cwd: repo, stdio: 'inherit' });
};
const shapePath = join(scratch, 'shape.sculta');
writeFileSync(shapePath, source);
const glbPath = resolve(repo, 'src/art/assets/logFlume.glb');
sculta(['eval', '--scene', '--out', glbPath, shapePath]);

/** Where each piece stands in the review picture only. */
const APART: Record<string, string> = {
  log: '0, 0, 0.3',
  duck: '-2.4, 0, 0',
  beaver: '-4, 0, 0',
  post: '-4, -0.75, 0',
  bay: '3.4, 0, 0.5',
  belt: '3.4, 0, 0.5',
  house: '3.4, 3.4, 0.5',
};
const channel = (colour: number, shift: number): string => (((colour >> shift) & 0xff) / 255).toFixed(4);
const paint = Object.entries(FLUME_COLOURS)
  .map(([part, colour]) => `${part} = ${part} | move(${APART[part.split('_')[0] as string]}) | color(${channel(colour, 16)}, ${channel(colour, 8)}, ${channel(colour, 0)})`)
  .join('\n');
const renderPath = join(scratch, 'render.sculta');
writeFileSync(renderPath, `${source}\n\n# Review render only: colours from kitStyles.ts\n${paint}\n`);
sculta(['render', '--scene', '--view', 'iso', '--size', '1200', '--out', resolve(repo, 'art/renders/log-flume.png'), renderPath]);

packGlbAsset({
  glbPath,
  modulePath: resolve(repo, 'src/art/assets/logFlumeGlb.ts'),
  constantName: 'LOG_FLUME_GLB_BASE64',
  label: 'sculpt:log-flume',
  budgetBytes: 260 * 1024,
  docLines: [
    '**The log flume’s pieces, as authored geometry.** Do not edit — generated.',
    '',
    'Written by `pnpm run sculpt:log-flume` from `art/sculta/log_flume.sculta`',
    '(Sculta), with its sizes read from `src/world/flume/dimensions.ts`.',
    '',
    'Shape only: `src/world/flume/kitStyles.ts` owns the colours and',
    '`src/world/flume/kit.ts` reads the pieces.',
  ],
});
