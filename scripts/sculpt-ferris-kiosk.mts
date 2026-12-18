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
 * 3. **Pack** the `.glb` into `src/art/assets/ferrisKioskGlb.ts`, the module
 *    the game imports.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FERRIS_KIOSK_DEPTH,
  FERRIS_KIOSK_LEDGE,
  FERRIS_KIOSK_PLINTH,
  FERRIS_KIOSK_PLINTH_PROUD,
  FERRIS_KIOSK_POST_R,
  FERRIS_KIOSK_SILL,
  FERRIS_KIOSK_WALL_TOP,
  FERRIS_KIOSK_WIDTH,
  FERRIS_KIOSK_WINDOW_TOP,
  FERRIS_KIOSK_WINDOW_WIDTH,
} from '../src/minigames/ferrisWheel/wheelPlan.ts';
import { FERRIS_KIOSK_STYLES } from '../src/art/models/ferrisKioskStyles.ts';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..');
const SCULTA = 'sculta-3d@0.4.7';

const sizes: Record<string, number> = {
  W: FERRIS_KIOSK_WIDTH,
  D: FERRIS_KIOSK_DEPTH,
  PLINTH: FERRIS_KIOSK_PLINTH,
  WALL_TOP: FERRIS_KIOSK_WALL_TOP,
  SILL: FERRIS_KIOSK_SILL,
  WIN_TOP: FERRIS_KIOSK_WINDOW_TOP,
  WIN_W: FERRIS_KIOSK_WINDOW_WIDTH,
  LEDGE: FERRIS_KIOSK_LEDGE,
  PROUD: FERRIS_KIOSK_PLINTH_PROUD,
  POST_R: FERRIS_KIOSK_POST_R,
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
packGlbAsset({
  glbPath,
  modulePath: resolve(repo, 'src/art/assets/ferrisKioskGlb.ts'),
  constantName: 'FERRIS_KIOSK_GLB_BASE64',
  label: 'sculpt:ferris-kiosk',
  /** Nine small parts, about a thousand triangles: ~42 KB as a module, so 60 KB leaves room for a second thought. */
  budgetBytes: 60 * 1024,
  docLines: [
    '**The Space Ferris Wheel’s ticket kiosk, as authored geometry.** Do not edit — generated.',
    '',
    'Written by `pnpm run sculpt:ferris-kiosk` from `art/sculta/ferris_kiosk.sculta`',
    '(Sculta), with its sizes read from `src/minigames/ferrisWheel/wheelPlan.ts`.',
    '',
    'Shape only: no colour, no material. `src/art/models/ferrisKioskStyles.ts` owns',
    'the colours and `src/art/models/ferrisKiosk.ts` builds the kiosk from this.',
  ],
});
