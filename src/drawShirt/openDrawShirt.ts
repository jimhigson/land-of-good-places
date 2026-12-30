import { gameStore } from '../state';
import type { PreviewChoice } from '../ui/characterCreationPreview';
import { chunkPart } from '../world/lazyChunks';
import type { DrawShirt } from './DrawShirt';

const DRAW_SHIRT = chunkPart<typeof import('./DrawShirt')>('her own T-shirt', 'src/drawShirt/DrawShirt.ts', () => import('./DrawShirt'));

let opening = false;

/**
 * Opens the drawing screen over everything in `container`: fetched the first
 * time, `null` if it would not come or is already on its way. What she draws
 * goes into the store as she draws it; `onDone` is given the shirt's colour.
 */
export async function openDrawShirt(
  container: HTMLElement,
  options: { readonly cloth: number; readonly look: () => PreviewChoice; readonly onDone: (cloth: number) => void; readonly mayOpen?: () => boolean },
): Promise<DrawShirt | null> {
  if (opening) return null;
  opening = true;
  try {
    const { DrawShirt } = await DRAW_SHIRT.load();
    if (options.mayOpen?.() === false) return null;
    const { shirtDesigns, shirtDesign } = gameStore.get().player;
    return new DrawShirt(container, {
      designs: shirtDesigns,
      worn: shirtDesign,
      cloth: options.cloth,
      look: options.look,
      onDrawn: (designs, worn) => gameStore.setShirtDesigns(designs, worn),
      onDone: ({ cloth }) => options.onDone(cloth),
    });
  } catch (error) {
    // No connection: everything stays as it was, and she can ask again.
    console.warn('The T-shirt drawing would not load', error);
    return null;
  } finally {
    opening = false;
  }
}
