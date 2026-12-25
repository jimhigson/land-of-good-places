import { chunkPart } from '../lazyChunks';
import type * as FastCoasterModule from './FastCoaster';

/** The fast coaster is a chunk of its own, fetched alongside the game rather than in the boot set (`main.ts`'s `loadGame`). */
export const FAST_COASTER_PART = chunkPart<typeof FastCoasterModule>(
  'the rollercoaster',
  'src/world/fastCoaster/FastCoaster.ts',
  () => import('./FastCoaster'),
);
