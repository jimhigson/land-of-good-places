import type { SpicyFace } from '../entities/SpicyFace';
import { discoverSecret, RED_SELFIE_SECRET, SPARKLY_SELFIE_SECRET } from '../state';

/** There is a photo of her: with a red face, or with fireworks in the sky of it, that is a secret. */
export function selfieTaken(spicy: Pick<SpicyFace, 'isRed'> | null, fireworks = false): void {
  if (spicy?.isRed) discoverSecret(RED_SELFIE_SECRET);
  if (fireworks) discoverSecret(SPARKLY_SELFIE_SECRET);
}
