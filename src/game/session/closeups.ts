import type { ReptileHouse } from '../../world/reptileHouse/ReptileHouse';
import type { PlayerSessions } from './PlayerSessions';

/**
 * **A found baby snake is having its close-up** (`reptileHouse/babyCloseup.ts`):
 * it has the child who found it, in her own picture. Her tapped walk ends,
 * any press of hers sends her camera home, and nothing she presses is for
 * anything else. The other child plays on.
 *
 * Once a frame, after every child's controls are read and before anybody
 * walks. Answers whether player one's is up, which is what hides her buttons.
 */
export function holdForCloseups(sessions: PlayerSessions, reptileHouse: ReptileHouse, paused: boolean): boolean {
  const { all } = sessions;
  for (let i = 0; i < all.length; i += 1) {
    const { player, input, tapNavigator } = all[i]!;
    if (paused || !reptileHouse.closeupOf(player)) continue;
    tapNavigator.cancel();
    if (input.anyPress) reptileHouse.skipCloseup(player);
    input.swallow();
  }
  return reptileHouse.babyCloseup.active;
}
