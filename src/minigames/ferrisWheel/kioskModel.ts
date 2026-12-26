import { chunkPart } from '../../world/lazyChunks';
import type * as FerrisKioskModule from '../../art/models/ferrisKiosk';

/**
 * **The ticket kiosk's model is a chunk of its own**, fetched with the game
 * rather than carried in the boot set (`check:boot-chunk`'s budget: its `.glb`
 * alone was 43 KB as it was packed then, and the boot had 14 KB to spare).
 *
 * It is in the park from the first frame, so nothing waits for a door:
 * `main.ts`'s `loadGame()` fetches it alongside the game itself and Rapier,
 * and `new Game` finds it {@link FERRIS_KIOSK_MODEL.loaded} — the same failure
 * as the game's own chunk if it cannot be had. Node builds the park
 * synchronously, so every headless builder provides it
 * (`scripts/lib/eagerInteriors.mts`).
 */
export const FERRIS_KIOSK_MODEL = chunkPart<typeof FerrisKioskModule>(
  "the ferris wheel's ticket kiosk",
  'src/art/models/ferrisKiosk.ts',
  () => import('../../art/models/ferrisKiosk'),
);
