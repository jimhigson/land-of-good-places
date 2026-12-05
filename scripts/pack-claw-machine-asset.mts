/**
 * **Turns `src/art/assets/clawMachine.glb` into the module the game imports.**
 *
 * ```
 * pnpm run pack:claw-machine
 * ```
 *
 * `art/blend/claw_machine_build.py` writes `claw_machine.blend`,
 * `claw_machine_export.py` writes the `.glb`, and `pnpm run blend:claw-machine`
 * runs the three steps in order. This is always the last of them.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const here = dirname(fileURLToPath(import.meta.url));

packGlbAsset({
  glbPath: resolve(here, '../src/art/assets/clawMachine.glb'),
  modulePath: resolve(here, '../src/art/assets/clawMachineGlb.ts'),
  constantName: 'CLAW_MACHINE_GLB_BASE64',
  label: 'pack:claw-machine',
  /**
   * 560 KB: about 20 000 triangles on the day it landed, half of them the
   * 36-capsule pile that the zoom comes in close on. The budget is there to
   * catch a subdivision slip, not to be grown into.
   */
  budgetBytes: 560 * 1024,
  docLines: [
    '**The arcade claw machine (#825), as authored geometry.** Do not edit — generated.',
    '',
    'Written by `pnpm run blend:claw-machine`, which runs',
    '`art/blend/claw_machine_build.py` (the authoring source), then',
    '`claw_machine_export.py`, then this packer.',
    '',
    'One node per colour role, coloured by `src/art/models/clawMachineStyles.ts`;',
    'its numbers are in `src/world/arcade/clawMachineDimensions.ts`, and its nodes,',
    'pivots and conventions in `art/blend/CLAW_MACHINE_CONTRACT.md`.',
    '',
    'Shape only: no colour, no material, no texture.',
  ],
});
