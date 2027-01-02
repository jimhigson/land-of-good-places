import { spaceHasNightSky, spaceIsIndoors } from '../../world/indoors';
import { spaceStem } from '../../world/occupied';
import { snowOnTopsInPicture } from '../../world/snowOnTops';
import { SPACE_GARDEN } from '../../world/spaces';
import type { World } from '../../world';
import type { ViewScope } from './viewScope';

/** What {@link worldScope} asks of the game: its world, and where each picture's child is. */
export interface WorldScopeHost {
  readonly world: World;
  /** Which space the child picture `index` is of stands in (`world/spaces.ts`). */
  spaceOf(index: number): string;
}

/**
 * **The space picture `index` is a picture of**: where its child stands,
 * with one exception. While player one looks out of a hotel window she has
 * not moved, but her picture is of the park and the frame is lit as the park
 * is (`HotelInterior.playerIsInside` is false for exactly that): a room she is
 * in that the frame does not count as indoors is the park's picture. With
 * two players that look is in her own picture, and another child's is the
 * same: the hotel says whose picture is out of a window (`Hotel.looksOut`).
 */
export function pictureSpace(host: WorldScopeHost, index: number): string {
  const space = host.spaceOf(index);
  if (!spaceIsIndoors(space)) return space;
  if (index === 0 ? !host.world.playerInAnyInterior : looksOut(host.world, index)) return SPACE_GARDEN;
  return space;
}

/** Whether the child picture `index` is of is looking out of a hotel window. */
function looksOut(world: World, index: number): boolean {
  const player = world.players.at(index)?.player;
  return player !== undefined && world.hotel.looksOut(player);
}

/** Whether the child picture `index` is of is asleep in the hotel: the night over her bed is her picture's alone. */
function asleep(world: World, index: number): boolean {
  const player = world.players.at(index)?.player;
  return player !== undefined && world.hotel.nappingOf(player);
}

/**
 * **Each picture shows its own child's place, lit as that place is.** With
 * two players in two spaces (one in the hotel, one out in the park), both
 * spaces are in the one scene and the frame's light is player one's. Before
 * each picture is drawn this makes the scene that picture's:
 *
 * - only her space is drawn (`DrawnSpaces.drawOnly`, a mask): a room's own
 *   lights hang under its root, so they go out of the other picture with it;
 * - the sun, the moon, the haze and the sky are the park's or a room's
 *   (`DayNight.useRig`), player one's picture having exactly what the frame
 *   left (`restRig`: her door's frame of lag and the hotel's window moment
 *   are hers and are kept);
 * - a room has none of the park's lamp light and no snow on its things
 *   (`BulbLight.useRig`, `snowOnTopsInPicture`).
 *
 * After the last picture everything is the frame's own again, so what runs
 * between frames (`isDrawn` gates the simulation) never sees a mask.
 *
 * One scope, added by `ParkRender` the first time it draws more than one
 * picture: with one player none of this is ever called.
 */
export function worldScope(host: WorldScopeHost): ViewScope {
  const { world } = host;
  return {
    enter(index: number): void {
      const space = pictureSpace(host, index);
      const stem = spaceStem(space);
      world.drawnSpaces.drawOnly(stem);
      if (index === 0) world.dayNight.restRig();
      else world.dayNight.useRig(spaceIsIndoors(space), spaceHasNightSky(space) || asleep(world, index));
      const room = stem !== SPACE_GARDEN;
      world.bulbLight.useRig(room);
      snowOnTopsInPicture(room);
      // The planetarium's lights are down only for a child who is watching its show.
      world.planetarium.lightsInPicture(index);
      // The library's books are grey where the child whose picture it is has read them.
      world.library.booksInPicture(index);
    },
    leave(): void {
      world.drawnSpaces.drawOnly(null);
      world.dayNight.restRig();
      world.bulbLight.useRig(false);
      snowOnTopsInPicture(false);
      world.planetarium.lightsInPicture(null);
      world.library.booksInPicture(null);
    },
  };
}
