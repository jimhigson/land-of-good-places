/**
 * **Builds the Space Ferris Wheel's ticket kiosk.**
 *
 * ```
 * pnpm run sculpt:ferris-kiosk
 * ```
 *
 * The wheel is procedural (`src/minigames/ferrisWheel/wheelProp.ts`), so its
 * kiosk is modelled in Sculta (`pnpm dlx sculta-3d@0.4.7`), headless, from
 * `art/sculta/ferris_kiosk.sculta` — the authoring source. Three steps, all
 * here so none can be run without the others:
 *
 * 1. **Shape.** The kiosk's sizes are read from `wheelPlan.ts`, their one
 *    owner, and written in front of the `.sculta` source — the Sculta file
 *    keeps no copy of any of them. Exported to `src/art/assets/ferrisKiosk.glb`,
 *    shape only (ASSET_MANIFEST.md: a `.glb` carries no colour).
 * 2. **Review render**, `art/renders/ferris-kiosk.png`: the same source with
 *    each part coloured from `src/art/models/ferrisKioskStyles.ts`, the table
 *    the game paints the kiosk from. The colours go into this picture only,
 *    never into the `.glb`.
 * 3. **Hold** the `.glb` to its budget (`lib/modelBudgets.mts`).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FERRIS_GATE_BEAM_R,
  FERRIS_GATE_BEAM_Y,
  FERRIS_GATE_POST_PAD_R,
  FERRIS_GATE_POST_R,
  FERRIS_GATE_SPAN,
  FERRIS_KIOSK_FIN,
  FERRIS_KIOSK_LEDGE,
  FERRIS_KIOSK_PLINTH,
  FERRIS_KIOSK_PLINTH_PROUD,
  FERRIS_KIOSK_SILL,
  FERRIS_KIOSK_WALL_TOP,
  FERRIS_KIOSK_WIDTH,
  FERRIS_KIOSK_WINDOW_TOP,
  FERRIS_KIOSK_WINDOW_WIDTH,
} from '../src/minigames/ferrisWheel/wheelPlan.ts';
import { FERRIS_KIOSK_STYLES } from '../src/art/models/ferrisKioskStyles.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..');
const SCULTA = 'sculta-3d@0.4.7';

const sizes: Record<string, number> = {
  W: FERRIS_KIOSK_WIDTH,
  PLINTH: FERRIS_KIOSK_PLINTH,
  WALL_TOP: FERRIS_KIOSK_WALL_TOP,
  SILL: FERRIS_KIOSK_SILL,
  WIN_TOP: FERRIS_KIOSK_WINDOW_TOP,
  WIN_W: FERRIS_KIOSK_WINDOW_WIDTH,
  LEDGE: FERRIS_KIOSK_LEDGE,
  PROUD: FERRIS_KIOSK_PLINTH_PROUD,
  FIN: FERRIS_KIOSK_FIN,
  SPAN: FERRIS_GATE_SPAN,
  POST_R: FERRIS_GATE_POST_R,
  PAD_R: FERRIS_GATE_POST_PAD_R,
  BEAM_Y: FERRIS_GATE_BEAM_Y,
  BEAM_R: FERRIS_GATE_BEAM_R,
};
const header = Object.entries(sizes)
  .map(([name, value]) => `${name} = ${value}`)
  .join('\n');
const source = `# Sizes from src/minigames/ferrisWheel/wheelPlan.ts\n${header}\n\n${readFileSync(resolve(repo, 'art/sculta/ferris_kiosk.sculta'), 'utf8')}`;

const scratch = mkdtempSync(join(tmpdir(), 'ferris-kiosk-'));
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', SCULTA, ...args], { cwd: repo, stdio: 'inherit' });
};

// 1. Shape.
const shapePath = join(scratch, 'shape.sculta');
writeFileSync(shapePath, source);
const glbPath = resolve(repo, 'src/art/assets/ferrisKiosk.glb');
sculta(['eval', '--scene', '--out', glbPath, shapePath]);

// 2. Review render, coloured from the game's own table.
const channel = (colour: number, shift: number): string => (((colour >> shift) & 0xff) / 255).toFixed(4);
const paint = Object.entries(FERRIS_KIOSK_STYLES)
  .map(([part, style]) => `${part} = ${part} | color(${channel(style.colour, 16)}, ${channel(style.colour, 8)}, ${channel(style.colour, 0)})`)
  .join('\n');
const renderPath = join(scratch, 'render.sculta');
writeFileSync(renderPath, `${source}\n\n# Review render only: colours from ferrisKioskStyles.ts\n${paint}\n`);
sculta(['render', '--scene', '--view', 'quad', '--size', '1024', '--out', resolve(repo, 'art/renders/ferris-kiosk.png'), renderPath]);

// 3. Pack.
holdToBudget(glbPath);
