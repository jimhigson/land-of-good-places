/**
 * **The Artist's Keeb-Kerb, as one kit the game and the pet both load.**
 *
 * The game (#791) and the pet (#801) each draw her from the Artist's file
 * with the same reader, builder and ear tuning. Imported statically by both,
 * those would become a chunk the bundler shares between two lazy chunks and
 * names after whatever it holds, and a lazy chunk that imports a lazy chunk
 * cannot be fetched again after a failure (`check:boot-chunk`, clause 4). So
 * this is the one door: everyone reaches what is here with
 * `await import()` through a `chunkPart` (retried under a fresh URL like any
 * lazy chunk), never with a static import of what it re-exports. The game's
 * door is `gameKit.ts`.
 */
import PERSONAS from '../../art/assets/keebKerbPersonas.json' with { type: 'json' };

export { loadKeebKerbAsset } from './glbAsset';
export { createKeebKerbGlbFigure } from './glbFigure';
/** The primitive figure (the game's hero when no file is read; the keychain's charm, which reaches it on its own). */
export { createKeebKerbFigure } from './figure';
/** What she looks like (`look.ts`): boot-safe, and in the boot once the keychain is, but reached through here by the game. */
export { KEEB_KERB_LOOK } from './look';
export { TUNING } from './tuning';
/** The Artist's runtime tables (`keebKerbPersonas.json`): the game's personalities read their rest from it. */
export const KEEB_KERB_PERSONAS = PERSONAS;
