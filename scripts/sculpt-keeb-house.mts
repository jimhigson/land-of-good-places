/**
 * **Sculpts Keeb-Kerb's house and the dinner inside it**, in Sculta (never Blender): `pnpm run sculpt:keeb-house`.
 *
 * `art/sculta/keeb_house.sculta` with its sizes from
 * `src/world/keebHouse/dimensions.ts`, to `src/art/assets/keebHouse.glb`, and a
 * review render in the game's own colours.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as D from '../src/world/keebHouse/dimensions.ts';
import { KEEB_HOUSE_COLOURS } from '../src/art/models/keebHouseStyles.ts';
import { HOUSE_COLOURS, MIXED } from '../src/minigames/keebStories/colours.ts';
import * as S from '../src/minigames/keebStories/sizes.ts';
import { housePaint } from './lib/housePaint.mts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';

const sizes: Record<string, number> = {
  DOME_R: D.KEEB_HOUSE_DOME_RADIUS,
  DOME_H: D.KEEB_HOUSE_DOME_HEIGHT,
  RING_R: D.KEEB_HOUSE_RING_RADIUS,
  RING_H: D.KEEB_HOUSE_RING_HEIGHT,
  ARCH_X: D.KEEB_HOUSE_ARCH_HALF,
  ARCH_H: D.KEEB_HOUSE_ARCH_HEIGHT,
  ARCH_Z: D.KEEB_HOUSE_ARCH_FRONT_Z,
  DOOR_X: D.KEEB_HOUSE_DOOR_HALF,
  DOOR_H: D.KEEB_HOUSE_DOOR_HEIGHT,
  DOOR_Z: D.KEEB_HOUSE_DOOR_Z,
  HALL_Z: D.KEEB_HOUSE_HALL_Z,
  CHIM_X: D.KEEB_HOUSE_CHIMNEY_X,
  CHIM_Z: D.KEEB_HOUSE_CHIMNEY_Z,
  TOP_Y: D.KEEB_HOUSE_TOP_Y,
  SKIRT: D.KEEB_HOUSE_SKIRT,
};
const header = Object.entries(sizes).map(([name, value]) => `${name} = ${value}`).join('\n');
const source = `# Sizes from src/world/keebHouse/dimensions.ts\n${header}\n\n${readFileSync(resolve(repo, 'art/sculta/keeb_house.sculta'), 'utf8')}`;

const scratch = mkdtempSync(join(tmpdir(), 'keeb-house-'));
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', SCULTA, ...args], { cwd: repo, stdio: 'inherit' });
};
const shapePath = join(scratch, 'shape.sculta');
writeFileSync(shapePath, source);
const glbPath = resolve(repo, 'src/art/assets/keebHouse.glb');
sculta(['eval', '--scene', '--smooth', '40', '--out', glbPath, shapePath]);

// What is inside: his room and the dinner.
const dinnerSizes = { TABLE_R: S.TABLE_RADIUS, TABLE_H: S.TABLE_HEIGHT, SEAT_H: S.SEAT_HEIGHT, STOOL_H: S.STOOL_HEIGHT };
const dinnerSource = `${housePaint(false)}\n${Object.entries(dinnerSizes).map(([name, value]) => `${name} = ${value}`).join('\n')}\n\n${readFileSync(resolve(repo, 'art/sculta/keeb_dinner.sculta'), 'utf8')}`;
const dinnerPath = join(scratch, 'dinner.sculta');
writeFileSync(dinnerPath, dinnerSource);
const dinnerGlb = resolve(repo, 'src/art/assets/keebDinner.glb');
sculta(['eval', '--scene', '--smooth', '40', '--out', dinnerGlb, dinnerPath]);
holdToBudget(dinnerGlb);

const channel = (colour: number, shift: number): string => (((colour >> shift) & 0xff) / 255).toFixed(4);
const paint = Object.entries(KEEB_HOUSE_COLOURS)
  .map(([part, colour]) => {
    // The door and its star are modelled at their hinge; the picture hangs them.
    const hung = part === 'door' || part === 'star' ? ` | move(${-D.KEEB_HOUSE_DOOR_HALF}, ${-D.KEEB_HOUSE_DOOR_Z}, 0)` : '';
    return `${part} = ${part}${hung} | color(${channel(colour, 16)}, ${channel(colour, 8)}, ${channel(colour, 0)})`;
  })
  .join('\n');
const renderPath = join(scratch, 'render.sculta');
writeFileSync(renderPath, `${source}\n\n# Review render only: colours from keebHouseStyles.ts\n${paint}\n`);
sculta(['render', '--scene', '--view', process.argv[2] ?? 'iso', '--size', '1000', '--out', resolve(repo, 'art/renders/keeb-house.png'), renderPath]);

holdToBudget(glbPath);

// Everything on the table and in the room, set out in rows.
const parts = [...dinnerSource.matchAll(/^([a-z]+)_([a-z]+) = /gm)].map(([, thing, colour]) => ({ thing: thing!, colour: colour! })).filter(({ thing }) => thing !== 'paint');
const things = [...new Set(parts.map(({ thing }) => thing))];
const rows = parts
  .map(({ thing, colour }) => {
    const value = colour === MIXED ? null : HOUSE_COLOURS[colour as keyof typeof HOUSE_COLOURS];
    if (value === undefined) throw new Error(`keeb_dinner.sculta: '${thing}_${colour}' names no colour in keebStories/colours.ts`);
    const at = things.indexOf(thing);
    const food = at >= things.indexOf('plate');
    const place = food ? [(at % 6) * 1.1 - 2.7, -4.5 - Math.floor((at - things.indexOf('plate')) / 6) * 1.2] : [(at - 4) * 3.2, 3 + (at % 2) * 4];
    return `${thing}_${colour} = ${thing}_${colour} | move(${place[0]}, ${place[1]}, 0)${value === null ? '' : ` | color(${channel(value, 16)}, ${channel(value, 8)}, ${channel(value, 0)})`}`;
  })
  .join('\n');
const rowsPath = join(scratch, 'dinner-render.sculta');
writeFileSync(rowsPath, `${dinnerSource.replace(housePaint(false), housePaint(true))}\n\n# Review render only\n${rows}\n`);
sculta(['render', '--scene', '--view', 'iso', '--size', '1400', '--out', resolve(repo, 'art/renders/keeb-dinner.png'), rowsPath]);
