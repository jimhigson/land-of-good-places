/**
 * **Turns `src/art/assets/welcomeSign.glb` into the module the game imports.**
 *
 * ```
 * pnpm run pack:welcome-sign
 * ```
 *
 * The welcome sign just inside the gate — the first asset authored in Sculta
 * rather than Blender. Its source is `art/sculta/welcome_sign.sculta`, whose
 * header gives the one `pnpm dlx sculta-3d@0.4.7 eval …` line that writes the
 * `.glb`; this is always the step after it.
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
  glbPath: resolve(here, '../src/art/assets/welcomeSign.glb'),
  modulePath: resolve(here, '../src/art/assets/welcomeSignGlb.ts'),
  constantName: 'WELCOME_SIGN_GLB_BASE64',
  label: 'pack:welcome-sign',
  /**
   * 150 KB, against the gate arch's 120 just outside it.
   *
   * It ships at about 130 KB. Sculta writes 32-bit positions and normals with
   * no quantisation, so a vertex costs 24 bytes; there are about 4 300 of
   * them. Where they are, if this ever needs trimming: the two clouds (one
   * shared mesh, 721 vertices — four unioned spheres split their normals
   * along every seam), the stripe (408) and the knob (322). Left and right of
   * every pair are one mesh already.
   */
  budgetBytes: 150 * 1024,
  docLines: [
    '**The welcome sign, as authored geometry.** Do not edit — generated.',
    '',
    'Written by `pnpm dlx sculta-3d@0.4.7 eval` from',
    '`art/sculta/welcome_sign.sculta` (the authoring source, whose header has',
    'the exact command), then `pnpm run pack:welcome-sign`.',
    '',
    'Shape only, as the game reads it: `src/art/models/welcomeSign.ts` owns the',
    'colours and paints the board. Origin at the middle of the sign, on the',
    'ground, facing +Z.',
  ],
});
