/**
 * **Keeb-Kerb's pet body, for Node** (#799).
 *
 * In the browser the body is a lazy part that fetches the Artist's file and
 * reads it with its face atlas (`KEEB_KERB_PET_BODY`, `src/art/models/pets.ts`).
 * Node has no image decoder, so here the same file is read without its images
 * — the face draws unmapped, which is all a check measuring shape and motion
 * needs — and provided up front, the way `eagerInteriors.mts` provides rooms.
 *
 * The axolotl's body (`AXOLOTL_PET_BODY`, #1070) is provided here too: it is
 * the other lazy pet, and whatever builds every pet needs both.
 *
 * **Import this before anything builds a Keeb-Kerb or an axolotl**: `createPet('keebKerb')`
 * throws, naming this file, if it has not run. `eagerInteriors.mts` imports
 * it, so every headless park has it.
 */
import * as axolotlPet from '../../src/art/models/axolotlPet.ts';
import { AXOLOTL_PET_BODY, KEEB_KERB_PET_BODY, keebKerbPetFigures } from '../../src/art/models/pets.ts';
import * as figureKit from '../../src/minigames/keebKerb/figureKit.ts';
import { readKeebKerbAsset } from '../../src/minigames/keebKerb/glbAsset.ts';
import { KEEB_KERB_LOW_GLB_BASE64 } from '../../src/art/assets/keebKerbLowGlb.ts';
import { base64ToArrayBuffer } from '../../src/art/style/glb.ts';

if (!KEEB_KERB_PET_BODY.loaded) {
  const asset = await readKeebKerbAsset('pet', base64ToArrayBuffer(KEEB_KERB_LOW_GLB_BASE64), { images: false });
  KEEB_KERB_PET_BODY.provide(keebKerbPetFigures(figureKit, asset));
}
if (!AXOLOTL_PET_BODY.loaded) AXOLOTL_PET_BODY.provide(axolotlPet);
