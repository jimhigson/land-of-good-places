/**
 * **Sculpts Keeb-Kerb's house**, in Sculta (never Blender): `pnpm run sculpt:keeb-house`.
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
