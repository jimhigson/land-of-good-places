import type { FramePlayer } from '../core/types';
import { spaceAt } from './spaces';

/**
 * **Which spaces have a child in them**, this frame.
 *
 * With one player that is the one space she stands in, which is what the
 * game has always asked (`spaceAt` of her position). With two it is both
 * theirs: a room is drawn, lit and alive for whichever child is in it, and
 * the park goes on while either of them is in it.
 *
 * `out` is cleared and filled: the caller keeps one set for good, so a frame
 * allocates nothing. With `players` absent or null it holds exactly
 * `spaceAt(playerPosition)`.
 */
export function occupiedSpaces(
  players: readonly FramePlayer[] | null | undefined,
  playerPosition: { readonly x: number; readonly z: number },
  out: Set<string>,
): Set<string> {
  out.clear();
  out.add(spaceAt(playerPosition.x, playerPosition.z));
  // Player one is `playerPosition`; the others say their own space.
  if (players) for (let i = 1; i < players.length; i += 1) out.add(players[i]!.space);
  return out;
}

/**
 * The building a space belongs to: the part of its id before the first dot
 * (`castle.mall` is `castle`, `hotel.ocean` is `hotel`, `reptileHouse.forecourt`
 * is `reptileHouse`, `garden` is `garden`). These are the names `World` hands
 * `DrawnSpaces.register`, so a stem says which roots a space is drawn from.
 */
export function spaceStem(space: string): string {
  const dot = space.indexOf('.');
  return dot < 0 ? space : space.slice(0, dot);
}

/** Whether any space in `occupied` belongs to the building `stem` ({@link spaceStem}). Nothing is allocated. */
export function stemIn(occupied: ReadonlySet<string>, stem: string): boolean {
  for (const space of occupied) {
    if (space === stem) return true;
    if (space.length > stem.length && space.charCodeAt(stem.length) === 46 && space.startsWith(stem)) return true;
  }
  return false;
}
