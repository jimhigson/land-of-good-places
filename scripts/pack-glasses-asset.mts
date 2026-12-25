/**
 * **Turns `src/art/assets/glasses.glb` into the module the game fetches.**
 *
 * ```
 * pnpm run pack:glasses
 * ```
 *
 * The last step of `pnpm run blend:glasses`, after `export:glasses-fit`
 * (`art/blend/glasses_fit.json`), `glasses_build.py` (`glasses.blend`) and
 * `glasses_export.py` (the `.glb`). The module is a lazy chunk of its own
 * (`glasses.ts`' `GLASSES_GLB`), outside the boot set.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const here = dirname(fileURLToPath(import.meta.url));

packGlbAsset({
  glbPath: resolve(here, '../src/art/assets/glasses.glb'),
  modulePath: resolve(here, '../src/art/assets/glassesGlb.ts'),
  constantName: 'GLASSES_GLB_Z85',
  label: 'pack:glasses',
  encoding: 'z85',
  /**
   * Three pairs, about twenty thousand triangles between them. Lazy, so not
   * boot-set weight; it catches a slip past `glasses_build.py`'s triangle
   * budget — finer rims, floats again.
   */
  budgetBytes: 160 * 1024,
  docLines: [
    '**Her glasses: sunglasses, star glasses and heart glasses, each a frame and a lens.** Do not edit — generated.',
    '',
    'Written by `pnpm run blend:glasses`, which runs `export:glasses-fit` (the',
    "kid's head, measured), `art/blend/glasses_build.py` (the authoring source;",
    'numbers in `glasses_constants.py`), `glasses_export.py`, then this packer.',
    'Shape and lens UVs only: `src/art/models/glasses.ts` paints it.',
  ],
});
