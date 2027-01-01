import type { InteractZone } from '../interact';
import type { World } from '../World';
import type { Actor } from './Actor';

/** Something in the park with tap targets. One that takes no `by` is player one's, and says so by leaving `everyone` off its zones. */
interface ZoneSource {
  interactZones(by?: Actor): readonly InteractZone[];
}

/**
 * **Every tap target in the park, as `by` finds them** (`World.interactZones`):
 * each subsystem's, in order. `by` is the child they are for; absent, player
 * one, as every caller before there were two meant.
 *
 * **Every subsystem is handed `by`, converted or not.** One that is not yet
 * converted ignores it and answers as for player one; its zones do not say
 * `everyone`, so they are never offered to another child (`zonesFor` in
 * `interact.ts`). One that is converted adds the parameter to its own
 * `interactZones(by?: Actor)` and nothing here changes for it.
 */
export function parkZones(world: World, by?: Actor): InteractZone[] {
  const sources: (ZoneSource | null | false)[] = [
    world.building,
    world.hotel,
    world.reptileHouse,
    world.library,
    world.arcade,
    world.planetarium,
    world.penguinHouse,
    // The arcade's wild Keeb-Kerb, for whichever child is in the arcade herself.
    (by ? world.arcade.isInside(by.player) : world.arcade.playerIsInside) && world.arcadeWildlife,
    world.stalls,
    world.railRace,
    world.facePaintStall,
    world.keychainShop,
    world.chipStall,
    world.train,
    // The Sky Cruiser's "Ride Skyride", on its entry platform: the car there for her.
    world.coaster,
    // Each ride's lift, at both its doors: a tap walks her there and calls it.
    world.rideLifts,
    // "Ride Balloon", on the basket standing on its deck.
    world.balloon,
    // "Watch Fireworks", anywhere in the picnic area.
    world.fireworks,
    // "Ride Rollercoaster", on its platform with the train in.
    ...world.thrillRides,
    world.parkDrawn && world.fountainAxolotl,
    world.flowers,
    // "Pick up snow" and "Throw" for a child after player one: player one's are the game's own (`SnowPrompt`).
    world.snowballs,
    world.entrance,
  ];
  const zones: InteractZone[] = [];
  for (const source of sources) {
    if (!source) continue;
    const found = source.interactZones(by);
    for (let i = 0; i < found.length; i += 1) zones.push(found[i]!);
  }
  return zones;
}
