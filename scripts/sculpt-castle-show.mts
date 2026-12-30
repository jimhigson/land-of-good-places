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
import { dropHidden, type SeenFrom } from './lib/dropHidden.mts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', 'sculta-3d@0.4.7', ...args], { cwd: repo, stdio: 'inherit' });
};

const shape = resolve(repo, 'art/sculta/castle_show.sculta');
const glb = resolve(repo, 'src/art/assets/castleShow.glb');
// Rounded across anything flatter than a six-sided rod's edge, so few sides still look round and draw no ink line along them.
sculta(['eval', '--scene', '--smooth', '64', '--out', glb, shape]);
/** Where each thing can be looked at from: what stands is walked round, what hangs on a wall is not. The throne, its dais and the plinths are solid just as drawn, so they stay whole. */
const ON_WALL: SeenFrom = { low: -60, high: 60, round: 88 };
const SEEN_FROM: Readonly<Record<string, SeenFrom | null>> = {
  dais: null, plinth: null, throne: null,
  shield: ON_WALL, crossed: ON_WALL,
  rack: { low: -10, high: 85, round: 100 },
  banner: { low: -60, high: 70, round: 180 },
  door: { low: -70, high: 85, round: 180 },
  lamp: { low: -90, high: 30, round: 180 },
  arm: { low: -90, high: 90, round: 180 },
};
const counts = dropHidden(glb, (thing) => (thing in SEEN_FROM ? (SEEN_FROM[thing] ?? null) : { low: -12, high: 88, round: 180 }));
console.log(`triangles, less what nobody can see: ${[...counts].map(([thing, [before, after]]) => `${thing} ${before} to ${after}`).join(', ')}`);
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
