import type { Screens } from '../core/input/Screens';
import { gameStore, type CharacterStore } from '../state';
import type { PreviewChoice } from '../ui/characterCreationPreview';
import { chunkPart } from '../world/lazyChunks';
import type { DrawShirt } from './DrawShirt';

const DRAW_SHIRT = chunkPart<typeof import('./DrawShirt')>('her own T-shirt', 'src/drawShirt/DrawShirt.ts', () => import('./DrawShirt'));

/** Where one is on its way: each child's own part of the screen, so two children may ask in the same moment. */
const opening = new Set<HTMLElement>();

/**
 * Opens the drawing screen over everything in `container`: fetched the first
 * time, `null` if it would not come or is already on its way. What she draws
 * goes into the store as she draws it; `onDone` is given the shirt's colour.
 */
export async function openDrawShirt(
  container: HTMLElement,
  options: {
    readonly cloth: number;
    readonly look: () => PreviewChoice;
    readonly onDone: (cloth: number) => void;
    readonly mayOpen?: () => boolean;
    /** Whose drawings: player one's unless another child's own store is given. */
    readonly store?: CharacterStore;
    /** What works it from her controls (`ActorScreen.buttons`): the page's unless given. */
    readonly on?: Screens;
  },
): Promise<DrawShirt | null> {
  if (opening.has(container)) return null;
  opening.add(container);
  try {
    const { DrawShirt } = await DRAW_SHIRT.load();
    if (options.mayOpen?.() === false) return null;
    const store = options.store ?? gameStore;
    const { shirtDesigns, shirtDesign } = store.get().player;
    return new DrawShirt(
      container,
      {
        designs: shirtDesigns,
        worn: shirtDesign,
        cloth: options.cloth,
        look: options.look,
        onDrawn: (designs, worn) => store.setShirtDesigns(designs, worn),
        onDone: ({ cloth }) => options.onDone(cloth),
      },
      options.on,
    );
  } catch (error) {
    // No connection: everything stays as it was, and she can ask again.
    console.warn('The T-shirt drawing would not load', error);
    return null;
  } finally {
    opening.delete(container);
  }
}
