/**
 * **Sculpts the three sauce bottles and the salt**, in Sculta: `pnpm run sculpt:sauce-bottles`.
 *
 * `art/sculta/sauce_bottles.sculta` with its sizes from
 * `src/art/models/saucePlan.ts`, to `src/art/assets/sauceBottles.glb`, and a
 * review render in the game's colours.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOTTLE_COLOURS } from '../src/art/models/chipStallStyles.ts';
import { BOTTLE_HIGH, BOTTLE_ROUND, LETTERS } from '../src/art/models/saucePlan.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const header = Object.entries(LETTERS).map(([letter, which]) => `${letter.toUpperCase()}_HIGH = ${BOTTLE_HIGH[which]}\n${letter.toUpperCase()}_R = ${BOTTLE_ROUND[which]}`).join('\n');
const source = `# Sizes from src/art/models/saucePlan.ts\n${header}\n\n${readFileSync(resolve(repo, 'art/sculta/sauce_bottles.sculta'), 'utf8')}\n`;
const scratch = mkdtempSync(join(tmpdir(), 'sauce-bottles-'));
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', 'sculta-3d@0.4.7', ...args], { cwd: repo, stdio: ['ignore', 'inherit', 'inherit'] });
};
const shapePath = join(scratch, 'shape.sculta');
writeFileSync(shapePath, source);
const glbPath = resolve(repo, 'src/art/assets/sauceBottles.glb');
sculta(['eval', '--scene', '--out', glbPath, shapePath]);

const channel = (colour: number, shift: number): string => (((colour >> shift) & 0xff) / 255).toFixed(4);
// They all stand on one spot: side by side.
const paint = Object.entries(BOTTLE_COLOURS)
  .map(([part, colour]) => `${part} = ${part} | move(${{ ketchup: -0.45, mayo: -0.1, spicy: 0.2, salt: 0.45 }[part.split('_')[0] as 'ketchup' | 'mayo' | 'spicy' | 'salt']}, 0, 0) | color(${channel(colour, 16)}, ${channel(colour, 8)}, ${channel(colour, 0)})`)
  .join('\n');
const renderPath = join(scratch, 'render.sculta');
writeFileSync(renderPath, `${source}\n\n# Review render only: colours from chipStallStyles.ts\n${paint}\n`);
sculta(['render', '--scene', '--view', process.argv[2] ?? 'quad', '--size', '1200', '--out', resolve(repo, 'art/renders/sauce-bottles.png'), renderPath]);
holdToBudget(glbPath);
