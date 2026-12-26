/**
 * **Makes the older readers' room's own pieces** — window seat, night window
 * and globe — in Sculta (never Blender): `pnpm run sculpt:older-room`.
 *
 * Runs `art/sculta/older_room.sculta` with the sizes of
 * `src/art/models/olderRoomPlan.ts` in front of it, into
 * `src/art/assets/olderRoom.glb`.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as plan from '../src/art/models/olderRoomPlan.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';
const glbPath = resolve(repo, 'src/art/assets/olderRoom.glb');
const sizes = {
  SW: plan.WINDOW_SEAT_WIDTH,
  SD: plan.WINDOW_SEAT_DEPTH,
  ST: plan.WINDOW_SEAT_TOP,
  NW: plan.NIGHT_WINDOW_WIDTH,
  NF: plan.NIGHT_WINDOW_FOOT,
  NT: plan.NIGHT_WINDOW_TOP,
  GR: plan.GLOBE_RADIUS,
  GM: plan.GLOBE_MIDDLE,
};
const scriptPath = join(mkdtempSync(join(tmpdir(), 'older-room-')), 'older_room.sculta');
writeFileSync(
  scriptPath,
  `${Object.entries(sizes).map(([name, value]) => `${name} = ${value}`).join('\n')}\n\n${readFileSync(resolve(repo, 'art/sculta/older_room.sculta'), 'utf8')}`,
);
execFileSync('pnpm', ['dlx', SCULTA, 'eval', '--strict', '--scene', '--out', glbPath, scriptPath], { cwd: repo, stdio: 'inherit' });
holdToBudget(glbPath);
