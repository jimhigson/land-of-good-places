/**
 * **Sculpts the planetarium**, in Sculta (never Blender): `pnpm run sculpt:planetarium`.
 *
 * `art/sculta/planetarium.sculta` with its sizes from
 * `src/world/planetarium/dimensions.ts`, to `src/art/assets/planetarium.glb`, and
 * a review render in the game's own colours.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as D from '../src/world/planetarium/dimensions.ts';
import { PLANETARIUM_COLOURS } from '../src/art/models/planetariumStyles.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';

const sizes: Record<string, number> = {
  DRUM_Z: D.PLANETARIUM_DRUM_Z,
  DRUM_R: D.PLANETARIUM_DRUM_RADIUS,
  DRUM_H: D.PLANETARIUM_DRUM_HEIGHT,
  DOME_R: D.PLANETARIUM_DOME_RADIUS,
  PORCH_X: D.PLANETARIUM_PORCH_HALF_X,
  PORCH_Z: D.PLANETARIUM_PORCH_FRONT_Z,
  PORCH_H: D.PLANETARIUM_PORCH_HEIGHT,
  DOOR: D.PLANETARIUM_DOOR_HALF,
  DOOR_H: D.PLANETARIUM_DOOR_HEIGHT,
  LEAVES_Z: D.PLANETARIUM_LEAVES_Z,
  SKIRT: D.PLANETARIUM_SKIRT,
};
const header = Object.entries(sizes).map(([name, value]) => `${name} = ${value}`).join('\n');
const source = `# Sizes from src/world/planetarium/dimensions.ts\n${header}\n\n${readFileSync(resolve(repo, 'art/sculta/planetarium.sculta'), 'utf8')}`;

const scratch = mkdtempSync(join(tmpdir(), 'planetarium-'));
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', SCULTA, ...args], { cwd: repo, stdio: 'inherit' });
};
const shapePath = join(scratch, 'shape.sculta');
writeFileSync(shapePath, source);
const glbPath = resolve(repo, 'src/art/assets/planetarium.glb');
sculta(['eval', '--scene', '--out', glbPath, shapePath]);

const channel = (colour: number, shift: number): string => (((colour >> shift) & 0xff) / 255).toFixed(4);
const paint = Object.entries(PLANETARIUM_COLOURS)
  .map(([part, colour]) => `${part} = ${part} | color(${channel(colour, 16)}, ${channel(colour, 8)}, ${channel(colour, 0)})`)
  .join('\n');
const renderPath = join(scratch, 'render.sculta');
writeFileSync(renderPath, `${source}\n\n# Review render only: colours from planetariumStyles.ts\n${paint}\n`);
sculta(['render', '--scene', '--view', process.argv[2] ?? 'iso', '--size', '1000', '--out', resolve(repo, 'art/renders/planetarium.png'), renderPath]);

holdToBudget(glbPath);
