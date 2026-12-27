/**
 * **Builds the shared ticket booth and the name board rides wear.**
 *
 * ```
 * pnpm run sculpt:ticket-booth
 * ```
 *
 * From `art/sculta/ticket_booth.sculta`, with its sizes read from their owner
 * (`src/world/ticketBooth/dimensions.ts`): the shape to
 * `src/art/assets/ticketBooth.glb`, a review picture in the Dodgems' colours to
 * `art/renders/ticket-booth.png`, and the `.glb` held to its budget.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as size from '../src/world/ticketBooth/dimensions.ts';
import { TICKET_BOOTHS } from '../src/world/ticketBooth/booths.ts';
import { ticketBoothColours } from '../src/art/models/ticketBoothStyles.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..');
const SCULTA = 'sculta-3d@0.4.7';

const sizes: Record<string, number> = {
  W: size.TICKET_BOOTH_WIDTH,
  D: size.TICKET_BOOTH_DEPTH,
  TOP: size.TICKET_BOOTH_WALL_TOP,
  SILL: size.TICKET_BOOTH_SILL,
  HEAD: size.TICKET_BOOTH_WINDOW_TOP,
  WIN: size.TICKET_BOOTH_WINDOW_WIDTH,
  FLOOR: size.TICKET_BOOTH_FLOOR,
  PROUD: size.TICKET_BOOTH_PLINTH_PROUD,
  LEDGE: size.TICKET_BOOTH_LEDGE,
  AWNING: size.TICKET_BOOTH_AWNING,
  SIGN_W: size.RIDE_SIGN_WIDTH,
  SIGN_H: size.RIDE_SIGN_HEIGHT,
  SIGN_T: size.RIDE_SIGN_THICKNESS,
  SIGN_LIFT: size.RIDE_SIGN_LIFT,
};
const header = Object.entries(sizes)
  .map(([name, value]) => `${name} = ${value}`)
  .join('\n');
const source = `# Sizes from src/world/ticketBooth/dimensions.ts\n${header}\n\n${readFileSync(resolve(repo, 'art/sculta/ticket_booth.sculta'), 'utf8')}`;

const scratch = mkdtempSync(join(tmpdir(), 'ticket-booth-'));
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', SCULTA, ...args], { cwd: repo, stdio: 'inherit' });
};

// 1. Shape.
const shapePath = join(scratch, 'shape.sculta');
writeFileSync(shapePath, source);
const glbPath = resolve(repo, 'src/art/assets/ticketBooth.glb');
sculta(['eval', '--scene', '--out', glbPath, shapePath]);

// 2. Review render, in the Dodgems' colours.
const channel = (colour: number, shift: number): string => (((colour >> shift) & 0xff) / 255).toFixed(4);
const paint = Object.entries(ticketBoothColours(TICKET_BOOTHS.dodgems.colour))
  .map(([part, colour]) => `${part} = ${part} | color(${channel(colour, 16)}, ${channel(colour, 8)}, ${channel(colour, 0)})`)
  .join('\n');
const renderPath = join(scratch, 'render.sculta');
writeFileSync(renderPath, `${source}\n\n# Review render only: the Dodgems' colours\n${paint}\n`);
sculta(['render', '--scene', '--view', 'quad', '--size', '1024', '--out', resolve(repo, 'art/renders/ticket-booth.png'), renderPath]);

// 3. Pack.
holdToBudget(glbPath);
