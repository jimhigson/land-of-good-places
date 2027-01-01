import type { World } from '../World';
import type { PlayerHost } from './ParkPlayers';

/**
 * **Everything in the park that is told who is playing**, in the order it is
 * told (`World.attachPlayer`): the buildings first (the castle installs the
 * ground sampler that makes its floors walkable), and the fountain and what
 * follows it `after` the fountain's own shallow water has been laid over that.
 *
 * Each is given player one by its `attachPlayer(player)`, as ever, and, once
 * it serves every child, the park's whole list by `attachPlayers(players)`
 * (`PlayerHost`). **A subsystem converts by adding the second**, and dropping
 * the first when nothing of it is player one's alone any more: nothing here
 * and nothing in `World` changes for it. Something new in the park that must
 * know who is playing is added to this list.
 */
export function parkHosts(world: World): { readonly before: readonly PlayerHost[]; readonly after: readonly PlayerHost[] } {
  const before: (PlayerHost | null | undefined)[] = [
    world.building,
    world.hotel,
    world.reptileHouse,
    world.library,
    world.arcade,
    world.planetarium,
    world.penguinHouse,
    // So she can walk into the Spooky House's door: `MiniGameStalls.checkDoors`.
    world.stalls,
    world.facePaintStall,
    world.keychainShop,
    world.chipStall,
    world.building.shops,
    world.train,
    world.train.platformWait,
    world.coaster,
    world.rideLifts,
    world.coaster.platformWait,
    world.railRace,
    world.ferrisWheel,
    world.balloon,
    world.fireworks,
    ...world.thrillRides,
    // The crowd pushes gently apart from her instead of walking through her (#31d): `NpcSystem.attachPlayer`.
    world.npcs,
    world.weatherShow,
    world.snowballs,
    // So the meadow can ask her to bend, pick and smell: `Flowers.pick`.
    world.flowers,
  ];
  // The cat bus last: it puts her aboard, if one is bringing her in.
  const after: PlayerHost[] = [world.fountain, world.fountainAxolotl, world.keebHouse, world.entrance];
  return { before: before.filter((host): host is PlayerHost => host != null), after };
}
