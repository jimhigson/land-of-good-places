import type * as ChipStallModule from '../../art/models/chipStall';
import type * as SauceBottlesModule from '../../art/models/sauceBottles';
import { chunkPart } from '../lazyChunks';

/** The chips stall's model and the cartons sold there: a chunk of its own, fetched with the game (`main.ts`'s `loadGame`), as the ticket booths' is. */
export const CHIP_STALL_MODEL = chunkPart<typeof ChipStallModule>('the chips stall', 'src/art/models/chipStall.ts', () => import('../../art/models/chipStall'));

/** The bottles of sauce: fetched as she opens the stall. */
export const SAUCE_BOTTLES = chunkPart<typeof SauceBottlesModule>('the sauce bottles', 'src/art/models/sauceBottles.ts', () => import('../../art/models/sauceBottles'));

export function chipStallModel(): typeof ChipStallModule {
  const model = CHIP_STALL_MODEL.loaded;
  if (!model) throw new Error("the chips stall's model has not loaded: main.ts's loadGame() fetches it, and scripts/lib/eagerInteriors.mts provides it on Node");
  return model;
}
