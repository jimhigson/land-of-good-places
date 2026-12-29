/**
 * **Sculpts what Keeb-Kerb's stories are told with**, in Sculta (never Blender): `pnpm run sculpt:keeb-stories`.
 *
 * `art/sculta/keeb_stories.sculta` to `src/art/assets/keebStories.glb`, and a
 * review render in the game's own colours. The room and the dinner are
 * `sculpt-keeb-house.mts`'s.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOUSE_COLOURS, MIXED } from '../src/minigames/keebStories/colours.ts';
import { housePaint } from './lib/housePaint.mts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = resolve(repo, 'art/sculta/keeb_stories.sculta');
const source = readFileSync(sourcePath, 'utf8');
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', 'sculta-3d@0.4.7', ...args], { cwd: repo, stdio: 'inherit' });
};
const glb = resolve(repo, 'src/art/assets/keebStories.glb');
const scratch = mkdtempSync(join(tmpdir(), 'keeb-stories-'));
const shapePath = join(scratch, 'shape.sculta');
writeFileSync(shapePath, `${housePaint(false)}\n\n${source}`);
sculta(['eval', '--scene', '--smooth', '40', '--out', glb, shapePath]);
holdToBudget(glb);

// Everything set out in rows.
const channel = (colour: number, shift: number): string => (((colour >> shift) & 0xff) / 255).toFixed(4);
const parts = [...source.matchAll(/^([a-z]+)_([a-z]+) = /gm)].map(([, thing, colour]) => ({ thing: thing!, colour: colour! }));
const things = [...new Set(parts.map(({ thing }) => thing))];
const rows = parts.map(({ thing, colour }) => {
  const value = colour === MIXED ? null : HOUSE_COLOURS[colour as keyof typeof HOUSE_COLOURS];
  if (value === undefined) throw new Error(`keeb_stories.sculta: '${thing}_${colour}' names no colour in keebStories/colours.ts`);
  const at = things.indexOf(thing);
  return `${thing}_${colour} = ${thing}_${colour} | move(${(at % 6) * 1.5}, ${-Math.floor(at / 6) * 1.7}, 0)${value === null ? '' : ` | color(${channel(value, 16)}, ${channel(value, 8)}, ${channel(value, 0)})`}`;
});
const rowsPath = join(scratch, 'rows.sculta');
writeFileSync(rowsPath, `${housePaint(true)}\n\n${source}\n\n# Review render only\n${rows.join('\n')}\n`);
sculta(['render', '--scene', '--view', 'iso', '--size', '1400', '--out', resolve(repo, 'art/renders/keeb-stories.png'), rowsPath]);
