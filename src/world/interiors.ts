import type { LazyPart } from './LazyPart';
import { PET_INVITE } from './petInvite/invites';
import { chunkPart } from './lazyChunks';
import { KEEB_KERB_PET_BODY } from '../art/models/pets';
import { TOY_BALLOONS_GLB } from '../art/models/balloons';
import { DOOR_FRAMES_GLB } from '../art/models/doorFrames';
import { HOTEL_SHARED_GLB } from '../art/models/hotelAssets';
import { PET_CLOTHES } from '../art/models/petClothes';
import { REPTILE_CREATURES_GLB } from '../art/models/reptileCreaturesAssets';
import { buildSparkMesh } from '../art/effects/flyingSparks';
import { createBoosterFire } from '../minigames/ferrisWheel/boosterFire';
import { LAZY_BODIES } from './building/shops/catalogue';
import { HOTEL_ROOM_Z, SPACE_ARCADE, SPACE_LIBRARY, SPACE_PENGUIN_HOUSE, SPACE_PLANETARIUM, SPACE_REPTILE_HOUSE, type SpaceId } from './spaces';
import { ScreenPass } from './weather/screenPass';
import { keepMouseOut, sayMouseOut } from '../ui/mouseIsHers';
import { castleFloorFor } from './building/floors';
import type * as FoodsModule from '../art/models/foods';
import type * as ReptileHallModule from './reptileHouse/hall';
import type * as FerrisShowModule from './ferrisWheel/show';
import type * as FireworksShowModule from './fireworks/show';
import type * as LibraryRoomModule from './library/room';
import type * as ArcadeRoomModule from './arcade/room';
import type * as PenguinHallModule from './penguinHouse/hall';
import { PENGUIN_SUIT } from './penguinHouse/suit';
import type * as PlanetariumRoomModule from './planetarium/room';
import { STAR_DATA } from './stars/catalogue';
import type * as HotelInteriorModule from './hotel/interior';
import type * as CastleInteriorModule from './building/castleInterior';
import type * as FountainAxolotlModule from './fountainAxolotl';

/**
 * **Every room that is fetched when she goes into it** — the one list.
 *
 * Each entry is a lazy chunk (`LazyPart`): a building keeps its outside, its
 * doors and its shell in the boot, and furnishes the inside from one of these
 * the first time she walks in. `main.ts` loads the ones a restored save or a
 * deep link starts inside before the game is built; `scripts/lib/eagerInteriors.mts`
 * provides every one of them to Node, which builds the whole park up front;
 * `check:boot-chunk` fails if any of them is reachable from the boot without
 * going through its `import()` here.
 *
 * Deliberately tiny and free of the buildings themselves: `main.ts` imports
 * it, and the boot must not pay for a building to ask whether a room is in.
 */

/**
 * What two of the shows below share, 4 KB, kept in the boot: a third chunk could
 * never be fetched again if it once failed (`check:boot-chunk`). Used here, or
 * the bundler takes it for unwanted.
 */
Object.freeze([buildSparkMesh, createBoosterFire, ScreenPass]);

/**
 * The same for what keeps the mouse off a panel in another child's half (the
 * claw, the feeding time, the star show's card share it), 1 KB.
 */
Object.freeze([keepMouseOut, sayMouseOut]);

/** Everything anybody eats, bite by bite: each room that has some waits for it. */
export const FOODS = chunkPart<typeof FoodsModule>('the foods', 'src/art/models/foods.ts', () => import('../art/models/foods'));

/** The Reptile House's hall floor: cases, enclosures, planting, the stall and the tortoise. */
export const REPTILE_HALL = chunkPart<typeof ReptileHallModule>('the Reptile House hall', 'src/world/reptileHouse/hall.ts', () => import('./reptileHouse/hall'), FOODS, DOOR_FRAMES_GLB, REPTILE_CREATURES_GLB, TOY_BALLOONS_GLB);

/** The Space Ferris Wheel's sky show: clouds, space, the four friends and the sparks — built on boarding. */
export const FERRIS_SHOW = chunkPart<typeof FerrisShowModule>('the ferris wheel sky show', 'src/world/ferrisWheel/show.ts', () => import('./ferrisWheel/show'));

/** The fireworks show: sparks, sounds, shots and the watching children — fetched as she nears the picnic area. */
export const FIREWORKS_SHOW = chunkPart<typeof FireworksShowModule>('the fireworks show', 'src/world/fireworks/show.ts', () => import('./fireworks/show'));

/** The Library's reading room and secret den: shell, furniture, books, the owl, the dragon, the cat. */
export const LIBRARY_ROOM = chunkPart<typeof LibraryRoomModule>('the Library reading room', 'src/world/library/room.ts', () => import('./library/room'), DOOR_FRAMES_GLB);

/** The Land Hotel's inside: five rooms, their furniture and solids, the guests, and the hotel kit's inside half. */
/**
 * The arcade's room (#791): its walls and its seven cabinets. Fetched as she
 * walks up to the coin-door and built behind its iris, as the library's is.
 */
export const ARCADE_ROOM = chunkPart<typeof ArcadeRoomModule>('the arcade room', 'src/world/arcade/room.ts', () => import('./arcade/room'));

/** The planetarium's room and its show. It needs the stars as well (`STAR_DATA`), which the park's sky has usually fetched. */
export const PLANETARIUM_ROOM = chunkPart<typeof PlanetariumRoomModule>('the planetarium room', 'src/world/planetarium/room.ts', () => import('./planetarium/room'));

/** The Penguin House: its hall, with the snow, the slide of ice and the penguins, and its igloo, stood up when this is here. Fetched quietly after the start (`laterParts.ts`). */
export const PENGUIN_ROOM = chunkPart<typeof PenguinHallModule>('the Penguin House hall', 'src/world/penguinHouse/hall.ts', () => import('./penguinHouse/hall'), PENGUIN_SUIT);

export const HOTEL_INTERIOR = chunkPart<typeof HotelInteriorModule>('the Land Hotel interior', 'src/world/hotel/interior.ts', () => import('./hotel/interior'), FOODS, PET_CLOTHES, DOOR_FRAMES_GLB, HOTEL_SHARED_GLB);

/** The castle's interior: fire, cloth and clutter on every storey, the great hall's banquet, the mall's stalls, and `castle.glb`. */
export const CASTLE_INTERIOR = chunkPart<typeof CastleInteriorModule>('the castle interior', 'src/world/building/castleInterior.ts', () => import('./building/castleInterior'), FOODS, DOOR_FRAMES_GLB, TOY_BALLOONS_GLB, HOTEL_SHARED_GLB);

/** The axolotl swimming in the fountain (#1070): fetched when she comes near and has not got it (`fountainAxolotlHome.ts`). */
export const FOUNTAIN_AXOLOTL = chunkPart<typeof FountainAxolotlModule>('the axolotl in the fountain', 'src/world/fountainAxolotl.ts', () => import('./fountainAxolotl'));

/** Every lazy room, for the boot's preloading and Node's providing. */
export const LAZY_INTERIORS: readonly LazyPart<unknown>[] = [REPTILE_HALL, FERRIS_SHOW, FIREWORKS_SHOW, LIBRARY_ROOM, ARCADE_ROOM, PLANETARIUM_ROOM, PENGUIN_ROOM, STAR_DATA, HOTEL_INTERIOR, CASTLE_INTERIOR];

/**
 * The rooms a boot must load before the game is built: the one a restored save
 * stands in (`SavedPlace.space`, a `world/spaces.ts` id) and the one a deep link
 * opens in. Every other road in goes through a door, which loads its own room
 * behind its iris; these two cannot, because the building adopts her where she
 * already is, in its constructor, and a room with no floor yet would be a shell
 * with no solids in it.
 */
export function interiorsToPreload(space: SpaceId | undefined, pathname: string): LazyPart<unknown>[] {
  const parts = new Set<LazyPart<unknown>>();
  if (space === SPACE_REPTILE_HOUSE) parts.add(REPTILE_HALL);
  if (pathname === '/reptile-house' || pathname === '/tortoise-ride') parts.add(REPTILE_HALL);
  if (pathname === '/ferris') parts.add(FERRIS_SHOW);
  if (pathname === '/fireworks') parts.add(FIREWORKS_SHOW);
  if (space === SPACE_LIBRARY) parts.add(LIBRARY_ROOM);
  // `/book?id=` too: a page that pictures the library draws the room's own
  // owl and shelves (`LazyBookReader` loads the room with the reader).
  if (pathname === '/library' || pathname === '/library-den' || pathname === '/book') parts.add(LIBRARY_ROOM);
  if (space === SPACE_ARCADE) parts.add(ARCADE_ROOM);
  if (pathname === '/arcade' || pathname === '/keeb-kerb' || pathname === '/claw-machine') parts.add(ARCADE_ROOM);
  if (space === SPACE_PLANETARIUM || pathname === '/planetarium' || pathname === '/star-show') for (const part of [PLANETARIUM_ROOM, STAR_DATA]) parts.add(part);
  if (space === SPACE_PENGUIN_HOUSE || pathname === '/penguin-house') parts.add(PENGUIN_ROOM);
  if (HOTEL_ROOM_Z.some(([room]) => room === space)) parts.add(HOTEL_INTERIOR);
  if (pathname === '/hotel' || pathname.startsWith('/hotel-')) parts.add(HOTEL_INTERIOR);
  // A save on any castle deck restores onto it (`Building.adoptRestoredPlayer`).
  if (space !== undefined && castleFloorFor(space)) parts.add(CASTLE_INTERIOR);
  if (pathname === '/castle') parts.add(CASTLE_INTERIOR);
  // Whichever place `/invite?ask=` is about: the castle's roof if it does not say.
  if (pathname === '/invite') for (const part of [CASTLE_INTERIOR, REPTILE_HALL, ARCADE_ROOM, PET_INVITE]) parts.add(part);
  // A room that builds a companion brings that companion's body when the body
  // is a lazy file (Keeb-Kerb's, #799): the hotel builds every companion (its
  // statues and its beds, `Hotel.furnish`), and the arcade is where the
  // Keeb-Kerb lives (`arcade/wildKeebKerb.ts`).
  if (parts.has(HOTEL_INTERIOR)) for (const body of LAZY_BODIES) parts.add(body);
  if (parts.has(ARCADE_ROOM)) parts.add(KEEB_KERB_PET_BODY);
  return [...parts];
}
