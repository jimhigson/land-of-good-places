/**
 * **Turns `src/art/assets/petClothes.glb` into the module the game fetches.**
 *
 * ```
 * pnpm run pack:pet-clothes
 * ```
 *
 * `art/blend/pet_clothes_build.py` writes `pet_clothes.blend`,
 * `pet_clothes_export.py` writes the `.glb`, and `pnpm run blend:pet-clothes`
 * runs all three steps in order; this is always the last of them. The module
 * is a lazy chunk of its own (`petClothes.ts`' `PET_CLOTHES`), outside the boot
 * set: it is fetched once a pet has something on.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const here = dirname(fileURLToPath(import.meta.url));

packGlbAsset({
  glbPath: resolve(here, '../src/art/assets/petClothes.glb'),
  modulePath: resolve(here, '../src/art/assets/petClothesGlb.ts'),
  constantName: 'PET_CLOTHES_GLB_Z85',
  label: 'pack:pet-clothes',
  encoding: 'z85',
  /**
   * 224 KB of glb, for about 28 000 triangles of cloth with a thickness. Lazy,
   * so this is not boot-set weight; it catches a slip past
   * `pet_clothes_build.py`'s triangle budget — a finer shell, a second dot
   * pattern, floats again.
   */
  budgetBytes: 224 * 1024,
  docLines: [
    "**The pets' clothes: four hats for any head, and coats, dresses and shoes fitted to each body.** Do not edit — generated.",
    '',
    'Written by `pnpm run blend:pet-clothes`, which runs',
    '`art/blend/pet_clothes_build.py` (the authoring source; numbers in',
    '`pet_clothes_constants.py`), then `pet_clothes_export.py`, then this packer.',
    'Shape only: `src/art/models/petClothesKit.ts` paints each garment from',
    '`PET_GARMENTS` and puts it on.',
  ],
});
