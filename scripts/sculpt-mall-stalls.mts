/**
 * **Sculpts the castle mall's stalls**, in Sculta: `pnpm run sculpt:mall-stalls`.
 *
 * `art/sculta/mall_stalls.sculta` with its sizes from
 * `src/world/building/shops/stallSizes.ts`, to `src/art/assets/mallStalls.glb`,
 * and a review render of one stall in the game's colours: `pnpm run
 * sculpt:mall-stalls floss iso`.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MALL_STALL_PAINT, type MallStallPart } from '../src/art/models/mallStallStyles.ts';
import * as S from '../src/world/building/shops/stallSizes.ts';
import { oneMeshEach } from './lib/oneMeshEach.mts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';

const sizes: Record<string, number> = {
  FOOTPRINT_HALF: S.FOOTPRINT_HALF,
  COUNTER_Z: S.COUNTER_Z,
  COUNTER_DEPTH: S.COUNTER_DEPTH,
  COUNTER_HALF_WIDTH: S.COUNTER_HALF_WIDTH,
  COUNTER_BOARD_Y: S.COUNTER_BOARD_Y,
  COUNTER_BOARD_THICKNESS: S.COUNTER_BOARD_THICKNESS,
  SHELF_Z: S.SHELF_Z,
  SHELF_TOP: S.SHELF_TOP,
  SHELF_HALF_WIDTH: S.SHELF_HALF_WIDTH,
  BACK_PANEL_Z: S.BACK_PANEL_Z,
  BACK_PANEL_HEIGHT: S.BACK_PANEL_HEIGHT,
  BOARD_WIDTH: S.BOARD_WIDTH,
  BOARD_HEIGHT: S.BOARD_HEIGHT,
  BOARD_THICK: S.BOARD_THICK,
  INTO: S.INTO,
  CANOPY_TOP: S.CANOPY_TOP,
  SIGN_FOOT: S.signFoot(S.CANOPY_TOP),
  SIGN_POST_X: S.SIGN_POST_X,
  PARASOL_Z: S.PARASOL.z,
  PARASOL_RIM: S.PARASOL.rim,
  PARASOL_X: S.PARASOL.x,
  PARASOL_Y: S.PARASOL.deep,
};
const header = Object.entries(sizes).map(([name, value]) => `${name} = ${value}`).join('\n');
const source = `# Sizes from src/world/building/shops/stallSizes.ts\n${header}\n\n${readFileSync(resolve(repo, 'art/sculta/mall_stalls.sculta'), 'utf8')}\n`;

const scratch = mkdtempSync(join(tmpdir(), 'mall-stalls-'));
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', SCULTA, ...args], { cwd: repo, stdio: ['ignore', 'inherit', 'inherit'] });
};
const shapePath = join(scratch, 'shape.sculta');
writeFileSync(shapePath, source);
const glbPath = resolve(repo, 'src/art/assets/mallStalls.glb');
sculta(['eval', '--scene', '--out', glbPath, shapePath]);
/** A list of shapes comes out numbered. */
const partOf = (name: string): MallStallPart => name.replace(/_\d+$/, '') as MallStallPart;
/** What hangs on the counter's front is never seen from the counter, nor a tape from the cloth it is sewn to. */
const hidden = (name: string, facing: { readonly y: number; readonly z: number }): boolean => (/_skirt/.test(name) && facing.z < -0.3) || (name === 'floss_tape' && facing.y < -0.3);
writeFileSync(glbPath, oneMeshEach(readFileSync(glbPath), partOf, hidden));

const [stall = 'floss', view = 'iso'] = process.argv.slice(2);
const channel = (colour: number, shift: number): string => (((colour >> shift) & 0xff) / 255).toFixed(4);
const paint = Object.entries(MALL_STALL_PAINT).map(([part, { colour }]) => {
  if (!part.startsWith('frame_') && !part.startsWith(`${stall}_`)) return `del("${part}")`;
  const hex = colour === 'accent' ? 0xffb6cf : colour;
  const moved = part.startsWith('frame_sign') ? ` | move(0, -PARASOL_Z, SIGN_FOOT)` : /^floss_(bowl|rim|head|wisp|pot|sticks)$/.test(part) ? ' | move(0.5, -1.1, 0.88)' : '';
  return `${part} = ${part}${moved} | color(${channel(hex, 16)}, ${channel(hex, 8)}, ${channel(hex, 0)})`;
});
const renderPath = join(scratch, 'render.sculta');
writeFileSync(renderPath, `${source}\n\n# Review render only: colours from mallStallStyles.ts\n${paint.join('\n')}\n`);
sculta(['render', '--scene', '--view', view, '--size', '1200', '--out', resolve(repo, 'art/renders/mall-stalls.png'), renderPath]);
holdToBudget(glbPath);
