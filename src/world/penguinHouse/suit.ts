import type * as PenguinSuitModule from '../../art/models/penguinSuit';
import { chunkPart } from '../lazyChunks';

/** The penguin suit, and its hood the keepers wear: fetched with the Penguin House, or before the park opens if she owns one. */
export const PENGUIN_SUIT = chunkPart<typeof PenguinSuitModule>('the penguin suit', 'src/art/models/penguinSuit.ts', () => import('../../art/models/penguinSuit'));
