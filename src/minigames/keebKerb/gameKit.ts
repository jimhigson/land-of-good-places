import { chunkPart } from '../../world/lazyChunks';
import type * as FigureKit from './figureKit';

/**
 * **The game's door to the figure kit** (`figureKit.ts`).
 *
 * Every module of the game that needs the feel numbers, the Artist's reader
 * or builder, or the Artist's tables takes them from here, never from
 * `tuning.ts`, `glbAsset.ts`, `glbFigure.ts`, `figure.ts`, `look.ts` or the JSON directly: a static
 * import of any of those puts it in the game's chunk and the kit's both, and
 * the bundler splits it into a third chunk the two share
 * (`check:boot-chunk` fails on it). Most of the game reads `TUNING` as it
 * loads (the sim's constants), so this waits for the kit at the top level:
 * the game's chunk finishes loading once the kit has, behind the curtain,
 * and a failed fetch of the kit is retried like any lazy chunk's.
 */
const FIGURE_KIT = chunkPart<typeof FigureKit>('keeb-kerb, the figure kit', 'src/minigames/keebKerb/figureKit.ts', () => import('./figureKit'));

const kit = await FIGURE_KIT.load();

export const TUNING = kit.TUNING;
export const loadKeebKerbAsset = kit.loadKeebKerbAsset;
export const createKeebKerbGlbFigure = kit.createKeebKerbGlbFigure;
export const createKeebKerbFigure = kit.createKeebKerbFigure;
export const KEEB_KERB_LOOK = kit.KEEB_KERB_LOOK;
export const KEEB_KERB_PERSONAS = kit.KEEB_KERB_PERSONAS;
