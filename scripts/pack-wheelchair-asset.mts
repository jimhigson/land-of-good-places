/**
 * **Turns `src/art/assets/wheelchair.glb` into the module the game imports.**
 *
 * ```
 * pnpm run pack:wheelchair
 * ```
 *
 * The wheelchair a child can choose in the character creator, and about one in
 * ten of the park's children ride in. Its source is `art/sculta/wheelchair.sculta`,
 * whose header gives the one `pnpm dlx sculta-3d@0.4.7 eval …` line that writes
 * the `.glb`; this is always the step after it.
 *
 * See `pack-kid-asset.mts` for why an asset ships as an imported module rather
 * than a fetched file, and `scripts/lib/pack-glb-asset.mts` for the
 * file-writing and budget check every `pack:<asset>` script shares.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const here = dirname(fileURLToPath(import.meta.url));

packGlbAsset({
  glbPath: resolve(here, '../src/art/assets/wheelchair.glb'),
  modulePath: resolve(here, '../src/art/assets/wheelchairGlb.ts'),
  constantName: 'WHEELCHAIR_GLB_BASE64',
  label: 'pack:wheelchair',
  /**
   * 160 KB. It ships at about 140 KB: Sculta writes 32-bit positions and
   * normals with no quantisation. Each wheel, tyre and caster is one shared
   * mesh placed twice (`inst`), so a pair costs one. If this ever needs
   * trimming, the frame (518 vertices, its tube bends split their normals) and
   * the wheel's spokes and push rim are where the vertices are.
   */
  budgetBytes: 160 * 1024,
  docLines: [
    '**The wheelchair, as authored geometry.** Do not edit — generated.',
    '',
    'Written by `pnpm dlx sculta-3d@0.4.7 eval` from',
    '`art/sculta/wheelchair.sculta` (the authoring source, whose header has',
    'the exact command), then `pnpm run pack:wheelchair`.',
    '',
    'Shape only, as the game reads it: `src/art/models/wheelchair.ts` owns the',
    'colours. Origin on the ground under the middle of the chair, facing +Z.',
  ],
});
