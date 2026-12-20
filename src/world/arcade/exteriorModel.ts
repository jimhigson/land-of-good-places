import { chunkPart } from '../lazyChunks';
import type * as ArcadeExteriorModule from '../../art/models/arcadeAssets';

/**
 * **The arcade's outside is a chunk of its own**, fetched with the game rather
 * than carried in the boot set (`check:boot-chunk`'s budget: its `.glb` is
 * about 228 KB of base64, and the boot set was 50 KB over once the wheelchair
 * had gone lazy and the face paints and model icons had come in).
 *
 * `new Arcade` builds it in `new World`, after `main.ts`'s `loadGame()` has
 * fetched it alongside the game itself, so it is there from the first frame
 * ({@link ARCADE_EXTERIOR_MODEL.loaded}), as the welcome sign and the spooky
 * house's outside are. Node builds the park synchronously, so every headless
 * builder provides it (`scripts/lib/eagerInteriors.mts`).
 */
export const ARCADE_EXTERIOR_MODEL = chunkPart<typeof ArcadeExteriorModule>(
  "the arcade's outside",
  'src/art/models/arcadeAssets.ts',
  () => import('../../art/models/arcadeAssets'),
);
