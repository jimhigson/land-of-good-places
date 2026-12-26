import { chunkPart } from '../lazyChunks';
import type * as WelcomeSignModule from '../../art/models/welcomeSign';

/**
 * **The welcome sign's model is a chunk of its own**, fetched with the game
 * rather than carried in the boot set (`check:boot-chunk`'s budget: its `.glb`
 * is 173 KB as it was packed then, and the boot set was 373 KB over once the spooky house
 * and the Rail Race station came in).
 *
 * The entrance builds it, and measures its footprint to place it, in
 * `new World` — after `main.ts`'s `loadGame()` has fetched it alongside the
 * game itself — so it is there from the first frame
 * ({@link WELCOME_SIGN_MODEL.loaded}). Node builds the park synchronously, so
 * every headless builder provides it (`scripts/lib/eagerInteriors.mts`).
 */
export const WELCOME_SIGN_MODEL = chunkPart<typeof WelcomeSignModule>(
  'the welcome sign',
  'src/art/models/welcomeSign.ts',
  () => import('../../art/models/welcomeSign'),
);
