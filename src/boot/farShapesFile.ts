import farShapesUrl from '../art/farShapes.json?url';
import { provideFarShapes } from '../core/farShapes';

let loading: Promise<void> | null = null;

/**
 * Fetches the shipped far-away shapes (`core/farShapes.ts`), once. Never
 * rejects: without them each is worked out as its model is met, and the game
 * only opens later for it.
 */
export function loadFarShapes(): Promise<void> {
  return (loading ??= fetch(farShapesUrl)
    .then(async (response) => {
      if (response.ok) provideFarShapes((await response.json()) as Record<string, string | null>);
    })
    .catch(() => {}));
}
