import { PET_KINDS, PET_RENDER_HEIGHT } from '../../art/models/pets';
import type { Physics } from '../../physics/Physics';
import type { WildHabitat } from './WildPets';
import { MEADOW_GRASS_HEIGHT, roofBurrows, roofMeadow } from './roofMeadow';
import { CASTLE_FLOORS } from './floors';

/** How many are out on the roof at once. */
export const ROOF_POPULATION = 4;

/**
 * **The roof garden's long grass as a habitat** (#406) — the meadow's cells,
 * its burrows, and every kind there is except Keeb-Kerb, which she meets in
 * the arcade and nowhere else (Jim, 2 Dec 2026; `keebKerbPet.ts`), and the
 * axolotl, who lives in the fountain (`fountainAxolotl.ts`).
 *
 * A diving creature sinks taller than the grass on purpose: it must disappear,
 * and `MEADOW_GRASS_HEIGHT` alone would leave its ears standing in the hole.
 *
 * `physics` is the world the roof is solid in — the pavilion, the benches, the
 * troughs — and `null` only for a test with no roof built.
 */
export function roofHabitat(deck: number, physics: Physics | null): WildHabitat {
  const floor = CASTLE_FLOORS[deck];
  return {
    name: `${deck}`,
    seed: 0x1d0e + deck * 31,
    originX: floor?.originX ?? 0,
    originZ: floor?.originZ ?? 0,
    cells: roofMeadow(deck).cells,
    burrows: roofBurrows(deck),
    sinkDepth: Math.max(PET_RENDER_HEIGHT, MEADOW_GRASS_HEIGHT + 0.8),
    kinds: PET_KINDS.filter((kind) => kind !== 'keebKerb' && kind !== 'axolotl'),
    population: () => ROOF_POPULATION,
    ...(physics && { physics }),
  };
}
