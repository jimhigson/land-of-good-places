/**
 * **Turns the balloon basket's `.glb` into the module the game imports.**
 *
 * ```
 * pnpm run pack:balloon-basket
 * ```
 *
 * The last step of `pnpm run blend:balloon-basket`, after
 * `art/blend/balloon_basket_build.py` (the authoring source) and
 * `balloon_basket_export.py`. See `scripts/lib/pack-glb-asset.mts`.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const here = dirname(fileURLToPath(import.meta.url));

packGlbAsset({
  glbPath: resolve(here, '../src/art/assets/balloonBasket.glb'),
  modulePath: resolve(here, '../src/art/assets/balloonBasketGlb.ts'),
  constantName: 'BALLOON_BASKET_GLB_Z85',
  label: 'pack:balloon-basket',
  /**
   * 64 KB. It is quantized and spelled in Z85 like the pets' file, because
   * the balloon stands in the park from the first frame. The build caps it at
   * 7 000 triangles, which is what #1017's code-drawn basket cost.
   */
  budgetBytes: 64 * 1024,
  encoding: 'z85',
  docLines: [
    '**The hot air balloon’s basket, as authored geometry.** Do not edit — generated.',
    '',
    'A wicker basket open on all four sides: a woven floor with real holes in it,',
    'a rolled cane rim round the floor, four twisted cane posts, a padded leather',
    'rail, and rope ties at the corners where the envelope’s lines come down.',
    '',
    'Written by `pnpm run blend:balloon-basket`, which runs',
    '`art/blend/balloon_basket_build.py` (the authoring source), then',
    '`balloon_basket_export.py`, then this packer. The numbers are',
    '`src/art/models/hotAirBalloonDimensions.ts`’s.',
    '',
    'Shape only: no colour, no material, no UVs, no normals. `src/art/models/hotAirBalloon.ts`',
    'colours every node and derives the normals.',
  ],
});
