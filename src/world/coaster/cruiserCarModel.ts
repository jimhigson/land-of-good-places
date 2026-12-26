import { chunkPart } from '../lazyChunks';
import type * as CruiserCarModule from '../../art/models/cruiserCar';

/**
 * **The Sky Cruiser's car model is a chunk of its own**, fetched with the game
 * rather than carried in the boot set (`check:boot-chunk`'s budget: its `.glb`
 * is about 100 KB as it was packed then, and the boot set had gone 2 KB over).
 *
 * The car is in the park from the first frame, so nothing waits for a door:
 * `main.ts`'s `loadGame()` fetches it alongside the game itself and Rapier,
 * and `new Coaster` finds it {@link CRUISER_CAR_MODEL.loaded} — the same failure
 * as the game's own chunk if it cannot be had. Node builds the park
 * synchronously, so every headless builder provides it
 * (`scripts/lib/eagerInteriors.mts`).
 */
export const CRUISER_CAR_MODEL = chunkPart<typeof CruiserCarModule>(
  "the Sky Cruiser's car",
  'src/art/models/cruiserCar.ts',
  () => import('../../art/models/cruiserCar'),
);
