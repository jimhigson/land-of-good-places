/**
 * **Turns `src/art/assets/pets.glb` into the module the game imports.**
 *
 * ```
 * pnpm run pack:pets
 * ```
 *
 * `art/blend/pets_build.py` writes `pets.blend`, `pets_export.py` writes the
 * `.glb`, and `pnpm run blend:pets` runs all three steps in order; this is
 * always the last of them. See `pack-kid-asset.mts` for why an asset ships as
 * an imported module rather than a fetched file, and
 * `scripts/lib/pack-glb-asset.mts` for the budget check every pack shares.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packGlbAsset } from './lib/pack-glb-asset.mts';

const here = dirname(fileURLToPath(import.meta.url));

packGlbAsset({
  glbPath: resolve(here, '../src/art/assets/pets.glb'),
  modulePath: resolve(here, '../src/art/assets/petsGlb.ts'),
  constantName: 'PETS_GLB_Z85',
  // Boot-set bytes: Z85 is 6% shorter than base64, about 7 KB here.
  encoding: 'z85',
  label: 'pack:pets',
  /**
   * 112 KB as a module. The pets load with the game (the creator's pet tab,
   * her parade), so this is boot-set weight, and `check:boot-chunk` had about
   * 120 KB of headroom when they arrived: the file is quantized
   * (`glb_quantize.py`) and `pets_build.py` holds a triangle budget, and this
   * catches a slip past both — a finer metaball, a second head, floats again.
   */
  budgetBytes: 112 * 1024,
  docLines: [
    "**The pets' authored meshes: the critters' body and head, every kind's ears and tail.** Do not edit — generated.",
    '',
    'Written by `pnpm run blend:pets`, which runs `art/blend/pets_build.py`',
    '(the authoring source; numbers in `pets_constants.py`), then',
    '`pets_export.py`, then this packer. Shape only: `src/art/models/pets.ts`',
    'owns every colour, outline and face. Read by `src/art/models/petAsset.ts`.',
  ],
});
