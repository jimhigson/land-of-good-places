import { chunkPart } from '../../world/lazyChunks';

/** What only two players need (`twoPlayers.ts`): `main.ts` waits for it before the park when two play. */
export const TWO_PLAYERS = chunkPart<typeof import('./twoPlayers')>('two players', 'src/game/session/twoPlayers.ts', () => import('./twoPlayers'));

/** The same, in hand. Two players are only ever made once it has come. */
export function twoPlayersHere(): typeof import('./twoPlayers') {
  const here = TWO_PLAYERS.loaded;
  if (!here) throw new Error('two players, and their part of the game was not waited for (main.ts, loadGame)');
  return here;
}

/** How far behind player one's autosave hers beats, so the two are never written in the same gap between frames (`SaveSystem.start`). */
export const SECOND_SAVE_DELAY_MS = 2500;
