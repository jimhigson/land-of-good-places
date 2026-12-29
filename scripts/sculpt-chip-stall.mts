/**
 * **Sculpts the chips stall and the carton sold at it**, in Sculta: `pnpm run sculpt:chip-stall`.
 *
 * `art/sculta/chip_stall.sculta` with its sizes from
 * `src/world/chipStall/dimensions.ts` and `src/art/models/chipsPlan.ts`, its
 * giant chips from `src/art/models/chipHeap.ts`, to
 * `src/art/assets/chipStall.glb`, and a review render in the game's colours.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEAP } from '../src/art/models/chipHeap.ts';
import { CHIP_STALL_COLOURS, type ChipStallPart } from '../src/art/models/chipStallStyles.ts';
import { CARTON, CHIP, CHIP_HALF } from '../src/art/models/chipsPlan.ts';
import { BOTTLE_HIGH, BOTTLE_ROUND, LETTERS, type Topping } from '../src/art/models/saucePlan.ts';
import * as D from '../src/world/chipStall/dimensions.ts';
import { oneMeshEach } from './lib/oneMeshEach.mts';
import { chipSection } from './lib/chipSection.mts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';

const sizes: Record<string, number> = {
  FOOT_X: D.CHIP_BOX_FOOT.x,
  FOOT_Y: D.CHIP_BOX_FOOT.z,
  RIM_X: D.CHIP_BOX_RIM.x,
  RIM_Y: D.CHIP_BOX_RIM.z,
  HIGH: D.CHIP_BOX_HIGH,
  CORNER: D.CHIP_BOX_CORNER,
  SKIRT: D.CHIP_SKIRT,
  WIN_X: D.CHIP_WINDOW.half,
  SILL: D.CHIP_WINDOW.sill,
  HEAD: D.CHIP_WINDOW.head,
  ROOM_X: D.CHIP_ROOM.half,
  ROOM_FRONT: D.CHIP_ROOM.front,
  ROOM_BACK: D.CHIP_ROOM.back,
  FLOOR: D.CHIP_ROOM.floor,
  CEILING: D.CHIP_ROOM.ceiling,
  COUNTER_X: D.CHIP_COUNTER.half,
  COUNTER_Y: D.CHIP_COUNTER.front,
  THICK: D.CHIP_COUNTER.thick,
  AWN_X: D.CHIP_AWNING.half,
  AWN_TOP: D.CHIP_AWNING.top,
  DROP: D.CHIP_AWNING.drop,
  AWN_OUT: D.CHIP_AWNING.out,
  TABLE_X: D.CHIP_TABLE.x,
  TABLE_Y: D.CHIP_TABLE.z,
  TABLE_R: D.CHIP_TABLE.r,
  TABLE_HIGH: D.CHIP_TABLE.high,
  PAR_R: D.CHIP_PARASOL.r,
  PAR_EDGE: D.CHIP_PARASOL.edge,
  PAR_TOP: D.CHIP_PARASOL.top,
  C_FOOT_X: CARTON.foot.x,
  C_FOOT_Y: CARTON.foot.z,
  C_RIM_X: CARTON.rim.x,
  C_RIM_Y: CARTON.rim.z,
  C_HIGH: CARTON.high,
  THICK_C: CHIP.thick,
  LONG: CHIP.long,
  HALF: CHIP_HALF,
  ...Object.fromEntries(Object.entries(LETTERS).flatMap(([letter, which]) => [[`${letter.toUpperCase()}_HIGH`, BOTTLE_HIGH[which]], [`${letter.toUpperCase()}_R`, BOTTLE_ROUND[which]]])),
};
const header = Object.entries(sizes).map(([name, value]) => `${name} = ${value}`).join('\n');
const heap = HEAP.map(({ colour, at, lean, turn, wide, deep, long, cut, section, taper = 1, bend = 0, nick }, i) => {
  // Its sections from under its foot to past where it is sawn off: a little less rounded there.
  const ring = (z: number, size: number, soft: number, aside: number): string => `(${z}, [${chipSection(section, wide * size, deep * size, soft).map(([x, y]) => `(${(x + aside).toFixed(4)}, ${y.toFixed(4)})`).join(', ')}])`;
  const past = long + 0.6;
  const rings = [ring(-0.3, 1, 1, 0), ...(bend ? [ring(long * 0.55, (1 + taper) / 2, 0.9, 0)] : []), ring(past, taper, 0.8, (bend * (past - long * 0.55)) / (long * 0.45))];
  const whole = `loft([${rings.join(', ')}])`;
  const sawn = `sawn(${whole}, ${long}, ${cut.join(', ')})`;
  return `chips_${colour}_${i} = heaped(${nick ? `nicked(${sawn}, ${wide * taper}, ${deep * taper}, ${long})` : sawn}, ${[...at, ...lean, turn].join(', ')})`;
}).join('\n');
const source = `# Sizes from src/world/chipStall/dimensions.ts and src/art/models/chipsPlan.ts\n${header}\n\n${readFileSync(resolve(repo, 'art/sculta/chip_stall.sculta'), 'utf8')}\n${heap}\n`;

const scratch = mkdtempSync(join(tmpdir(), 'chip-stall-'));
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', SCULTA, ...args], { cwd: repo, stdio: ['ignore', 'inherit', 'inherit'] });
};
const shapePath = join(scratch, 'shape.sculta');
writeFileSync(shapePath, source);
const glbPath = resolve(repo, 'src/art/assets/chipStall.glb');
sculta(['eval', '--scene', '--out', glbPath, shapePath]);
const partOf = (name: string): ChipStallPart => name.replace(/_\d+$/, '') as ChipStallPart;
writeFileSync(glbPath, oneMeshEach(readFileSync(glbPath), partOf));

const channel = (colour: number, shift: number): string => (((colour >> shift) & 0xff) / 255).toFixed(4);
const paint = [...Object.keys(CHIP_STALL_COLOURS).filter((name) => !/^chips_(?!bed)/.test(name)), ...HEAP.map(({ colour }, i) => `chips_${colour}_${i}`)]
  .map((part) => [part, CHIP_STALL_COLOURS[partOf(part)]] as const)
  // The carton's parts lie about at the stall's own middle: off the table's far side, and big enough to see.
  .map(([part, colour]) => `${part} = ${part}${/^(carton|chip$|chip_)/.test(part) ? ' | scale(5, 5, 5) | move(-4, -1, 0)' : ''}${part.startsWith('far_') ? ` | scale(3, 3, 3) | move(${{ ketchup: -5.6, mayo: -4.6, spicy: -3.6, salt: -2.8 }[part.split('_')[1] as Topping]}, -3, 0)` : ''} | color(${channel(colour, 16)}, ${channel(colour, 8)}, ${channel(colour, 0)})`)
  .join('\n');
const renderPath = join(scratch, 'render.sculta');
writeFileSync(renderPath, `${source}\n\n# Review render only: colours from chipStallStyles.ts\n${paint}\n`);
sculta(['render', '--scene', '--view', process.argv[2] ?? 'quad', '--size', '1200', '--out', resolve(repo, 'art/renders/chip-stall.png'), renderPath]);
holdToBudget(glbPath);
