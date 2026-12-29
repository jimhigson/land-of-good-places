/**
 * **Sculpts what is on show inside the castle**, in Sculta: `pnpm run sculpt:castle-show`.
 *
 * `art/sculta/castle_show.sculta` to `src/art/assets/castleShow.glb`, and a
 * review render in the game's own colours. `art/renders/castle-show.png`.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHOW_CLOTHS, SHOW_COLOURS, type ShowColour } from '../src/world/building/castleShow/colours.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', 'sculta-3d@0.4.7', ...args], { cwd: repo, stdio: 'inherit' });
};

const shape = resolve(repo, 'art/sculta/castle_show.sculta');
const glb = resolve(repo, 'src/art/assets/castleShow.glb');
sculta(['eval', '--scene', '--smooth', '40', '--out', glb, shape]);
// Packed: a third of the size, and it is fetched with the game.
execFileSync('python3', ['-c', 'import sys; from glb_quantize import quantize_glb; quantize_glb(sys.argv[1])', glb], { cwd: resolve(repo, 'art/blend'), stdio: 'inherit' });

// Every thing in a row, painted.
const source = readFileSync(shape, 'utf8');
const parts = [...source.matchAll(/^([a-z]+)_([a-z]+) = /gm)].map(([, thing, colour]) => ({ thing: thing!, colour: colour! as ShowColour }));
const names = [...new Set(parts.map(({ thing }) => thing))];
const channel = (colour: number, shift: number): string => (((colour >> shift) & 0xff) / 255).toFixed(4);
const rows = parts.map(({ thing, colour }) => {
  const value = colour === 'cloth' ? SHOW_CLOTHS[names.indexOf(thing) % SHOW_CLOTHS.length]! : SHOW_COLOURS[colour];
  if (value === undefined) throw new Error(`castle_show.sculta: '${thing}_${colour}' names no colour in castleShow/colours.ts`);
  const at = names.indexOf(thing);
  return `${thing}_${colour} = ${thing}_${colour} | move(${(at % 7) * 2 - 6}, ${-Math.floor(at / 7) * 3}, 0) | color(${channel(value, 16)}, ${channel(value, 8)}, ${channel(value, 0)})`;
});
const picture = join(mkdtempSync(join(tmpdir(), 'castle-show-')), 'render.sculta');
writeFileSync(picture, `${source}\n\n# Review render only\n${rows.join('\n')}\n`);
sculta(['render', '--scene', '--smooth', '40', '--view', process.argv[2] ?? 'iso', '--size', '1400', '--out', resolve(repo, 'art/renders/castle-show.png'), picture]);

holdToBudget(glb);
