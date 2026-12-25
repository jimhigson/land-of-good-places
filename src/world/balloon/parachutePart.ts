import { chunkPart } from '../lazyChunks';
import type * as ParachuteKitModule from './parachuteKit';

/**
 * **The parachute is fetched as she comes near the balloon**, not at boot
 * (`check:boot-chunk`'s budget): the jump, and the modelled pack, whose bytes
 * alone are 93 KB. `BalloonRide` asks for it, and she can only jump once it is
 * here. The canopy (`Chute.ts`) stays in the boot: it is small, and its
 * shaders are compiled with the park's own.
 */
export const PARACHUTE = chunkPart<typeof ParachuteKitModule>('the parachute', 'src/world/balloon/parachuteKit.ts', () => import('./parachuteKit'));
