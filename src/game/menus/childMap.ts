import type { WebGLRenderer } from 'three';
import { ParkMap, type ParkStand } from '../../ui/ParkMap';
import { PRIMARY_ACTION, pickInteractZone, standYOf, type InteractZone } from '../../world/interact';
import type { Selection } from '../../world/Selection';
import { SPACE_GARDEN } from '../../world/spaces';
import type { World } from '../../world/World';
import type { PlayerSession } from '../session/PlayerSession';

/**
 * **The park map of a child who is not player one**: the game's own
 * (`ui/ParkMap.ts`), made again for her. Her button is in her own row, her
 * marker is her, a pick walks her by her own tapped walk, and it opens in
 * her own half, divided again (`ParkMap.inPane`).
 *
 * A pick on a ride or a stall walks her there and uses it on arrival, with
 * her own selection and for her (`Game.attractionNear` is player one's; only
 * what is offered to her is found: `SessionActions.zones`). A pick from
 * inside a building lets her out of its front door first, behind her own
 * iris (`LeavableBuilding.leaveNow`, asked for her), as player one's does.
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
    attractionAt: (x, y, z) => useOnArrival(session, world, x, y, z),
    whereInPark,
    leaveBuilding: (then) => letOut(session, world, then),
    loadList: () => import('../../ui/ParkMapList'),
  });
}

/** What of a child the two below ask: her session's own members, by name. */
type MapChild = Pick<PlayerSession, 'player' | 'space'> & {
  readonly tapNavigator: Pick<PlayerSession['tapNavigator'], 'navigateTo'>;
  readonly actions: { zones(): readonly InteractZone[]; readonly selection: Pick<Selection, 'commitZone'> } | null;
};

/**
 * **A pick of hers that landed on a ride, a stall or a door**: walking her
 * there and using it on arrival, or null for open ground. Player one's is
 * `Game.attractionNear`; this asks **her** zones (only what is every child's
 * is offered to her) and commits with **her** selection, so what is used is
 * used for her.
 */
export function useOnArrival(child: MapChild, world: World, x: number, y: number, z: number): (() => void) | null {
  // Her own actions are made once she has her place in the park's list (`SessionActions.give`).
  const { actions } = child;
  if (!actions) return null;
  const zone = pickInteractZone(actions.zones(), x, y, z, world.players.of(child.player) ?? undefined);
  if (!zone) return null;
  // Its actions are read when it is used, not when it was picked: from inside a building that is once she is out.
  return () => {
    const offered = zone.actions?.(world.players.of(child.player) ?? undefined) ?? [];
    const primary = offered.find((action) => action.id === PRIMARY_ACTION) ?? offered[0];
    if (primary) actions.selection.commitZone(zone, primary);
    else child.tapNavigator.navigateTo(zone.standX, standYOf(zone), zone.standZ);
  };
}

/**
 * **Out of the building she is in, through its own front door**, then `then`
 * once her own iris has opened on her at the door. The door's own code, asked
 * for her. False, with nothing done, when it cannot happen now.
 */
export function letOut(child: MapChild, world: World, then: () => void): boolean {
  const building = world.buildingOf(child.space);
  if (!building) return false;
  return building.leaveNow(() => {
    // Not if something else has her by then: she is not in the park, or something is riding her.
    if (child.space !== SPACE_GARDEN || child.player.riding) return;
    then();
  }, child.player);
}
