import { chunkPart } from '../world/lazyChunks';

/** Her selfie camera (#1072), fetched the first time anybody takes one: the one chunk, whichever child asks. */
export const SELFIE = chunkPart<typeof import('./Selfie')>('selfie', 'src/selfie/Selfie.ts', () => import('./Selfie'));
