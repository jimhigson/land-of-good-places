import type { WebGLRenderer } from 'three';
import { ParkMap, type ParkStand } from '../../ui/ParkMap';
import { SPACE_GARDEN } from '../../world/spaces';
import type { World } from '../../world/World';
import type { PlayerSession } from '../session/PlayerSession';

/**
 * **The park map of a child who is not player one**: the game's own
 * (`ui/ParkMap.ts`), made again for her. Her button is in her own row, her
 * marker is her, a pick walks her by her own tapped walk, and it opens in
 * her own half, divided again (`ParkMap.inPane`).
 *
 * What it does not do for her yet: a pick on a ride or a stall only walks
 * her there (`Game.attractionNear` uses it for player one on arrival), and a
 * pick from inside a building is refused, since its door's own way out
 * (`LeavableBuilding.leaveNow`) is player one's: she walks out herself.
 *
 * `blocked`: something has her or her part of the screen.
 */
export function childMap(session: PlayerSession, world: World, renderer: WebGLRenderer, blocked: () => boolean): ParkMap {
  const { player, tapNavigator } = session;
  const whereInPark = (): ParkStand | null => {
    const { x, y, z } = player.position;
    const space = session.space;
    if (space === SPACE_GARDEN) return { x, y, z, facing: player.facing, inside: null };
    const building = world.buildingOf(space);
    const out = building?.wayOut() ?? null;
    return building && out ? { ...out, inside: building } : null;
  };
  return new ParkMap(session.screen.overlay(), {
    world,
    player,
    renderer,
    walkTo: (x, y, z) => tapNavigator.navigateTo(x, y, z),
    walkNear: (x, z) => tapNavigator.navigateNear(x, z),
    destination: () => tapNavigator.destination,
    blocked,
    attractionAt: () => null,
    whereInPark,
    leaveBuilding: () => false,
    loadList: () => import('../../ui/ParkMapList'),
  });
}
