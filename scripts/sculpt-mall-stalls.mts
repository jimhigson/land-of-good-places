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
import { PALETTE } from '../src/core/palette.ts';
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
  SIGN_FOOT: S.SIGN_FOOT,
  SIGN_POST_X: S.SIGN_POST_X,
  POST_Z: S.POST_Z,
  END_POST_X: S.END_POST_X,
  POLE_X: S.POLE_X,
  PICKET_Z: S.PICKET_Z,
  SIGN_Z_TOY: S.SIGN_Z.toy,
  SIGN_Z_ICE: S.SIGN_Z.iceCream,
  SIGN_Z_HAT: S.SIGN_Z.hat,
  SIGN_Z_EGG: S.SIGN_Z.surpriseEgg,
  TOY_BOX_X: S.TOY_BOX.x,
  TOY_BOX_Z: S.TOY_BOX.z,
  TOY_BOX_W: S.TOY_BOX.wide,
  TOY_BOX_D: S.TOY_BOX.deep,
  TOY_BOX_TOP: S.TOY_BOX.top,
  ICE_BOX_X: S.ICE_BOX.x,
  ICE_BOX_Z: S.ICE_BOX.z,
  ICE_BOX_W: S.ICE_BOX.wide,
  ICE_BOX_D: S.ICE_BOX.deep,
  ICE_BOX_TOP: S.ICE_BOX.top,
  ...Object.fromEntries(S.HAT_STEPS.flatMap(({ x, z, wide, deep, foot, top }, i) => Object.entries({ X: x, Z: z, W: wide, D: deep, FOOT: foot, TOP: top }).map(([name, value]) => [`HAT_${i + 1}_${name}`, value]))),
  HAT_BLOCK_R: S.HAT_BLOCK.top,
  HAT_BLOCK_OUT: S.HAT_BLOCK.bottom,
  HAT_BLOCK_H: S.HAT_BLOCK.high,
  GRASS_X: S.GRASS.x,
  GRASS_W: S.GRASS.wide,
  GRASS_D: S.GRASS.deep,
  GRASS_T: S.GRASS.thick,
  GRASS_1_TOP: S.GRASS_AT[0].top,
  WEIGHT_HIGH: S.WEIGHT_HIGH,
  PARASOL_Z: S.PARASOL.z,
  PARASOL_RIM: S.PARASOL.rim,
  PARASOL_X: S.PARASOL.x,
  PARASOL_Y: S.PARASOL.deep,
  SHIRT_RAIL_Y: S.SHIRT_RAIL_Y,
  SHIRT_THICK: S.SHIRT_THICK,
  EASEL_LEAN: S.EASEL.lean,
  EASEL_LEDGE: S.EASEL.ledge,
};
const header = Object.entries(sizes).map(([name, value]) => `${name} = ${value}`).join('\n');
/** What every stall has before it, and then each stall's own. */
const [shared, ...stalls] = readFileSync(resolve(repo, 'art/sculta/mall_stalls.sculta'), 'utf8').split(/^(?=# -{30,} )/m) as [string, ...string[]];
const sources = stalls.map((own) => `# Sizes from src/world/building/shops/stallSizes.ts\n${header}\n\n${shared}\n${own}\n`);

const scratch = mkdtempSync(join(tmpdir(), 'mall-stalls-'));
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', SCULTA, ...args], { cwd: repo, stdio: ['ignore', 'inherit', 'inherit'] });
};
const glbPath = resolve(repo, 'src/art/assets/mallStalls.glb');
/** A list of shapes comes out numbered. */
const partOf = (name: string): MallStallPart => name.replace(/_\d+$/, '') as MallStallPart;
/** What no one sees of a part: what is against another, or on the floor, or turned to the counter's own boards. In the game's axes. */
interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
const hidden = (name: string, facing: Point, at: Point): boolean => {
  const down = facing.y < -0.9; // flat-ok: in the stall's own frame
  // The feet of everything that stands on the floor.
  if (down && at.y < 0.07) return true; // flat-ok: in the stall's own frame
  if ('front' in MALL_STALL_PAINT[name as MallStallPart]) {
    return facing.z < -0.3 || facing.y < -0.5 || (/_(skirt|skirt_hem|swag|shell)$/.test(name) && facing.y > 0.9) || (name === 'pet_paw' && facing.z < 0.3); // flat-ok: in the stall's own frame
  }
  switch (name) {
    // Under the counter's planks, and between them and the boards.
    case 'frame_carcass':
      return Math.abs(facing.y) > 0.9; // flat-ok: in the stall's own frame
    case 'frame_ends':
      return Math.abs(facing.y) > 0.9 || facing.x * at.x < -0.5; // flat-ok: in the stall's own frame
    // Its edges are in the rim, and the rails' ends in its two sides.
    case 'frame_sign_panel':
      return Math.abs(facing.z) < 0.5;
    case 'frame_sign_rails':
      return Math.abs(facing.x) > 0.5;
    case 'floss_tape':
      return facing.y < -0.3; // flat-ok: in the stall's own frame
    // What stands on the counter, in a tray, or in a roof and the sign.
    case 'toy_chest':
    case 'ice_box':
    case 'hat_dresser':
    case 'egg_basket':
    case 'balloon_weight':
    case 'hat_foot':
    case 'floss_bowl':
    case 'floss_pot':
    case 'shirt_pot':
    case 'shirt_jar':
    case 'shirt_paint':
      return down;
    // Its top is against the sign's foot.
    case 'shirt_rubber':
      return Math.abs(facing.y) > 0.9; // flat-ok: in the stall's own frame
    case 'ice_scoop':
    case 'egg_little':
    case 'egg_spot':
      return facing.y < -0.35; // flat-ok: in the stall's own frame
    default:
      return /_post(s?)$/.test(name) && Math.abs(facing.y) > 0.9 && at.y > 1.9; // flat-ok: in the stall's own frame
  }
};
const made = sources.map((source, i) => {
  const shape = join(scratch, `${i}.sculta`);
  // The frame once.
  writeFileSync(shape, i === 0 ? source : `${source}\n${[...shared.matchAll(/^(frame_\w+) = /gm)].map(([, name]) => `del("${name}")`).join('\n')}\n`);
  sculta(['eval', '--scene', '--out', join(scratch, `${i}.glb`), shape]);
  return readFileSync(join(scratch, `${i}.glb`));
});
writeFileSync(glbPath, oneMeshEach(made, partOf, hidden));

const [stall = 'floss', view = 'iso'] = process.argv.slice(2);
const channel = (colour: number, shift: number): string => (((colour >> shift) & 0xff) / 255).toFixed(4);
const source = sources.find((one) => one.includes(`\n${stall}_`)) ?? sources[0]!;
const PLACED: Readonly<Record<string, string>> = { floss_machine: 'move(0.5, -1.1, 0.88)', frame_sign: 'move(0, -PARASOL_Z, SIGN_FOOT)' };
const paint = [...source.matchAll(/^([a-z]\w*) = /gm)].map(([, name]) => {
  const part = partOf(name!);
  if (!part.startsWith('frame_') && !part.startsWith(`${stall}_`)) return `del("${name}")`;
  const { colour } = MALL_STALL_PAINT[part];
  const hex = colour === 'accent' ? PALETTE.blossomPink : colour;
  const placed = part.startsWith('frame_sign') ? PLACED['frame_sign'] : /^floss_(bowl|rim|wisp|pot|sticks)$/.test(part) ? PLACED['floss_machine'] : null;
  return `${name} = ${name}${placed ? ` | ${placed}` : ''} | color(${channel(hex, 16)}, ${channel(hex, 8)}, ${channel(hex, 0)})`;
});
const renderPath = join(scratch, 'render.sculta');
writeFileSync(renderPath, `${source}\n\n# Review render only: colours from mallStallStyles.ts\n${paint.join('\n')}\n`);
sculta(['render', '--scene', '--view', view, '--size', '1200', '--out', resolve(repo, 'art/renders/mall-stalls.png'), renderPath]);
holdToBudget(glbPath);
