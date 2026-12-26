import { chunkPart } from '../lazyChunks';
import type * as CruiserStationModule from '../../art/models/cruiserStation';

/**
 * **The Sky Cruiser's station model is a chunk of its own**, as its car is
 * (`cruiserCarModel.ts`): its `.glb` is about 250 KB as it was packed then, which alone
 * put the boot set over `check:boot-chunk`'s budget.
 *
 * The station is in the park from the first frame, so `main.ts`'s `loadGame()`
 * fetches it with the game, Rapier and the car, and `buildCruiserStation` finds
 * it {@link CRUISER_STATION_MODEL.loaded}. Node builds the park synchronously,
 * so every headless builder provides it (`scripts/lib/eagerInteriors.mts`).
 */
export const CRUISER_STATION_MODEL = chunkPart<typeof CruiserStationModule>(
  'the Sky Cruiser station',
  'src/art/models/cruiserStation.ts',
  () => import('../../art/models/cruiserStation'),
);
