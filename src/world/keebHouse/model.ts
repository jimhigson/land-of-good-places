import type * as KeebHouseModule from '../../art/models/keebHouse';
import { chunkPart } from '../lazyChunks';

/**
 * The outside of Keeb-Kerb's house: a chunk of its own, fetched with the game
 * (`main.ts`'s `loadGame`), as the Spooky House's is (`spookyHouse/model.ts`).
 */
export const KEEB_HOUSE_MODEL = chunkPart<typeof KeebHouseModule>("the outside of Keeb-Kerb's house", 'src/art/models/keebHouse.ts', () => import('../../art/models/keebHouse'));
