import iciclesUrl from '../art/assets/icicles.glb?later&url';
import { modelPart } from '../core/modelFile';
import { chunkPart } from './lazyChunks';

export const ICICLES_GLB = modelPart('icicles', iciclesUrl);
/** The icicles that hang from the eaves in snow: fetched after the start (`laterParts.ts`). */
export const ICICLES_PART = chunkPart<typeof import('./icicles')>('the icicles', 'src/world/icicles.ts', () => import('./icicles'), ICICLES_GLB);
