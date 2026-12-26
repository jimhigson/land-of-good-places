import { chunkPart } from '../lazyChunks';
import type * as SpookyHouseModelModule from '../../art/models/spookyHouse';

/**
 * **The spooky house's outside is a chunk of its own**, fetched with the game
 * rather than carried in the boot set (`check:boot-chunk`'s budget: its `.glb`
 * is 233 KB as it was packed then, and the boot set was 373 KB over with it and the Rail
 * Race station both in).
 *
 * It stands in the park from the first frame, so nothing waits for a door:
 * `main.ts`'s `loadGame()` fetches it alongside the game itself, and the
 * booth (`minigames/stalls.ts`) finds it {@link SPOOKY_HOUSE_MODEL.loaded}.
 * Node builds the park synchronously, so every headless builder provides it
 * (`scripts/lib/eagerInteriors.mts`). The way in is lazy on its own
 * (`minigames/spookyHouse/SpookyHouse.ts`).
 */
export const SPOOKY_HOUSE_MODEL = chunkPart<typeof SpookyHouseModelModule>(
  "the spooky house's outside",
  'src/art/models/spookyHouse.ts',
  () => import('../../art/models/spookyHouse'),
);
