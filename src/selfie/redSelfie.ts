import type { SpicyFace } from '../entities/SpicyFace';
import { discoverSecret, RED_SELFIE_SECRET } from '../state';

/** There is a photo of her: with a red face, that is a secret. */
export function selfieTaken(spicy: Pick<SpicyFace, 'isRed'>, _sky = false): void {
  if (spicy.isRed) discoverSecret(RED_SELFIE_SECRET);
}
