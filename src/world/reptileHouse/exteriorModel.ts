import { chunkPart } from '../lazyChunks';
import type * as ReptileHouseGlbModule from '../../art/assets/reptileHouseGlb';

/**
 * **The Reptile House's outside is fetched with the game**, not carried in the
 * boot set (`check:boot-chunk`'s 5 MiB budget: its `.glb` is about 339 KB of
 * base64, and on 20 Dec 2026 the boot set stood at 5118 KB with 2 KB to spare,
 * so the next few kilobytes of anyone's code took it over).
 *
 * Only the bytes are a chunk of their own, as the arcade's are
 * (`world/arcade/exteriorModel.ts`). The code that reads them
 * (`art/models/reptileHouseAssets.ts`) shares `reptileKit.ts` with the
 * reptiles themselves, which are in the boot, and a lazy chunk may only lean
 * on the boot — so that code stays, and the bytes, which import nothing,
 * travel alone.
 *
 * `new ReptileHouse` builds the outside in `new World`, after `main.ts`'s
 * `loadGame()` has fetched these alongside the game itself, so it is there from
 * the first frame. Node builds the park synchronously, so every headless
 * builder provides it (`scripts/lib/eagerInteriors.mts`), and so does anything
 * that builds the house on its own.
 */
export const REPTILE_HOUSE_EXTERIOR_GLB = chunkPart<typeof ReptileHouseGlbModule>(
  "the Reptile House's outside",
  'src/art/assets/reptileHouseGlb.ts',
  () => import('../../art/assets/reptileHouseGlb'),
);
