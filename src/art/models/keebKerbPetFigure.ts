import { loadKeebKerbAsset, type KeebKerbAsset } from '../../minigames/keebKerb/glbAsset';
import { createKeebKerbGlbFigure } from '../../minigames/keebKerb/glbFigure';
import { TUNING } from '../../minigames/keebKerb/tuning';
import type { KeebKerbPetFigures } from './pets';

/**
 * **The Artist's Keeb-Kerb, as the pet's figure** (#799): the same file the
 * arcade game's hero is read from, in its low-detail cut (`keebKerbLow.glb`),
 * with the game's own ink and the game's own ragdoll ears. Jim's ruling: the
 * pet is the same character as the hero, so nothing here picks a colour, a
 * shape or a number of its own.
 *
 * A lazy chunk, reached only through `KEEB_KERB_PET_BODY` in `pets.ts`: the
 * reader, the builder and the file are 300 KB the park does not need until
 * she owns a Keeb-Kerb or walks into the room one lives in.
 */
export function keebKerbPetFigures(asset: KeebKerbAsset): KeebKerbPetFigures {
  return () => createKeebKerbGlbFigure(asset, { outlines: true, earPhysics: TUNING });
}

/** Fetches and reads the file (once a page, `glbAsset.ts`), then builds from it. Browser only. */
export async function loadKeebKerbPetFigures(): Promise<KeebKerbPetFigures> {
  return keebKerbPetFigures(await loadKeebKerbAsset('pet'));
}
