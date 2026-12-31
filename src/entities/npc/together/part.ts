import { chunkPart } from '../../../world/lazyChunks';
import type * as TogetherModule from './late';

/**
 * **Children going about together, and by jet pack, come once she is playing**: until then each walks on her own. Nobody
 * sees the difference in the first seconds, and what she waits for is smaller (`start-size.yml`).
 */
export const TOGETHER = chunkPart<typeof TogetherModule>('children going about together', 'src/entities/npc/together/late.ts', () => import('./late'));
