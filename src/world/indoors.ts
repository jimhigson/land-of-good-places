import { castleFloorFor } from './building/floors';
import { SPACE_GARDEN, SPACE_LIBRARY, SPACE_REPTILE_FORECOURT, type SpaceId } from './spaces';

/**
 * **Whether a space is lit as a room**: the sun, the moon and the sky's fill
 * are off in it, it has its own lights, and the haze is the room's.
 *
 * With one player the game asks each building in turn whether she is inside
 * (`World.playerInAnyInterior`), and that stays the owner of what the frame is
 * lit as. This is the same answer *by space*, for a picture that is not player
 * one's (`game/views/worldScope.ts`): two children are in two spaces, and each
 * half is lit for its own.
 *
 * - the park: outdoors;
 * - the castle: its mall and great hall are rooms, its roof garden is open to
 *   the sky (`CastleFloor.roofed`, which `Building.playerInRoofedInterior` reads);
 * - the Reptile House's forecourt: a lawn under the sky
 *   (`ReptileHouse.playerIsInside` is false on it);
 * - everywhere else (every hotel room, the library, the arcade, the
 *   planetarium, the Penguin House, the Reptile House's hall): a room.
 *
 * The one thing it does not know is the hotel's window moment
 * (`hotel/interior.ts`), when she is in a room and the park is the whole
 * picture: that is one picture over the whole screen and never a view's.
 */
export function spaceIsIndoors(space: SpaceId): boolean {
  if (space === SPACE_GARDEN || space === SPACE_REPTILE_FORECOURT) return false;
  const floor = castleFloorFor(space);
  if (floor) return floor.roofed;
  return true;
}

/**
 * **Whether a room's sky is the night's, whatever the clock says**: the
 * library's reading room, dim by Jim's brief (`World.update`'s
 * `setNapSkyOverride`). A nap in the hotel asks for the same, and is player
 * one's alone: the caller adds that.
 */
export function spaceHasNightSky(space: SpaceId): boolean {
  return space === SPACE_LIBRARY;
}
