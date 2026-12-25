import { chunkPart } from '../lazyChunks';
import type * as LogFlumeModule from './LogFlume';

/** The log flume is a chunk of its own, fetched alongside the game rather than in the boot set (`main.ts`'s `loadGame`). */
export const LOG_FLUME_PART = chunkPart<typeof LogFlumeModule>(
  'the log flume',
  'src/world/flume/LogFlume.ts',
  () => import('./LogFlume'),
);
