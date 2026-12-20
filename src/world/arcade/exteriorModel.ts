import { chunkPart } from '../lazyChunks';
import type * as ArcadeGlbModule from '../../art/assets/arcadeGlb';

/**
 * **The arcade's outside is fetched with the game**, not carried in the boot
 * set (`check:boot-chunk`'s budget: its `.glb` is about 228 KB of base64, and
 * the boot set was 50 KB over once the wheelchair had gone lazy and the face
 * paints and model icons had come in).
 *
 * Only the bytes are a chunk of their own. The code that reads them
 * (`art/models/arcadeAssets.ts`) shares its parts, styles and baking with the
 * arcade's room and claw machine, which are lazy chunks themselves, and a lazy
 * chunk may only lean on the boot — so that code stays in the boot, and the
 * bytes, which import nothing, travel alone.
 *
 * `new Arcade` builds the outside in `new World`, after `main.ts`'s
 * `loadGame()` has fetched these alongside the game itself, so it is there from
 * the first frame, as the welcome sign and the spooky house's outside are.
 * Node builds the park synchronously, so every headless builder provides it
 * (`scripts/lib/eagerInteriors.mts`).
 */
export const ARCADE_EXTERIOR_GLB = chunkPart<typeof ArcadeGlbModule>(
  "the arcade's outside",
  'src/art/assets/arcadeGlb.ts',
  () => import('../../art/assets/arcadeGlb'),
);
