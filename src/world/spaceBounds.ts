/**
 * **The edge of each space** — the garden's boundary, a circle round each
 * room, the castle floor's plate — and which edge a point is inside.
 *
 * Not what holds her in. Her body is held by what is solid: a room's walls,
 * the roof garden's battlement, the park's edge (`Garden.ts`'s leash). This is
 * the *map* of each space, for whatever has to know how far a space reaches
 * without walking it: the camera's look-around, which may look anywhere she
 * could walk and no further (`IsoCamera.setLookBounds`); the route lattice,
 * laid over one space's floor at a time (`NavGrid`); and the park map.
 *
 * **Purely positional**, as `spaceAt` is. Which space she is in is where she
 * stands, so the edge she is inside is too: nothing has to be told when she
 * goes through a door, and nothing can be left holding the last room's edge.
 */

import { HOTEL_PLAY_RADIUS } from '../core/constants';
import { circleBoundary, GARDEN_PLAY_BOUNDARY, type ParkBoundary } from './boundary';
import { CASTLE_FLOORS } from './building/floors';
import { castleFloorBounds } from './building/floorBounds';
import { ROOMS } from './hotel/layout';
import {
  REPTILE_FORECOURT_ORIGIN_X,
  REPTILE_FORECOURT_ORIGIN_Z,
  REPTILE_FORECOURT_RADIUS,
  REPTILE_HOUSE_ORIGIN_X,
  REPTILE_HOUSE_ORIGIN_Z,
  REPTILE_HOUSE_PLAY_RADIUS,
} from './reptileHouse/layout';
import { LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z, LIBRARY_PLAY_RADIUS } from './library/layout';
import { ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z, ARCADE_PLAY_RADIUS } from './arcade/layout';
import { PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, PENGUIN_PLAY_RADIUS } from './penguinHouse/dimensions';
import { PLANETARIUM_ORIGIN_X, PLANETARIUM_ORIGIN_Z, PLANETARIUM_PLAY_RADIUS } from './planetarium/layout';
import { SPACE_ARCADE, SPACE_GARDEN, SPACE_LIBRARY, SPACE_PENGUIN_HOUSE, SPACE_PLANETARIUM, SPACE_REPTILE_FORECOURT, SPACE_REPTILE_HOUSE, spaceAt, type SpaceId } from './spaces';

/**
 * Every room's edge, made once, on first asking (the roof garden's is the
 * castle's plan, which needs the solved park): an edge is asked for every
 * frame (the camera) and compared by identity (a route lattice is rebuilt when
 * its edge changes).
 */
let roomBounds: ReadonlyMap<SpaceId, ParkBoundary> | null = null;
const makeRoomBounds = (): ReadonlyMap<SpaceId, ParkBoundary> => new Map<SpaceId, ParkBoundary>([
  ...CASTLE_FLOORS.map((floor) => [floor.space, castleFloorBounds(floor)] as const),
  ...ROOMS.map((room) => [room.space, circleBoundary(HOTEL_PLAY_RADIUS, room.originX, room.originZ)] as const),
  [SPACE_REPTILE_HOUSE, circleBoundary(REPTILE_HOUSE_PLAY_RADIUS, REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z)],
  [SPACE_REPTILE_FORECOURT, circleBoundary(REPTILE_FORECOURT_RADIUS, REPTILE_FORECOURT_ORIGIN_X, REPTILE_FORECOURT_ORIGIN_Z)],
  [SPACE_LIBRARY, circleBoundary(LIBRARY_PLAY_RADIUS, LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z)],
  [SPACE_ARCADE, circleBoundary(ARCADE_PLAY_RADIUS, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z)],
  [SPACE_PENGUIN_HOUSE, circleBoundary(PENGUIN_PLAY_RADIUS, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z)],
  [SPACE_PLANETARIUM, circleBoundary(PLANETARIUM_PLAY_RADIUS, PLANETARIUM_ORIGIN_X, PLANETARIUM_ORIGIN_Z)],
]);

/** The edge of the space `(x, z)` is in: the garden's out in the park. */
export function playBoundsAt(x: number, z: number): ParkBoundary {
  const space = spaceAt(x, z);
  if (space === SPACE_GARDEN) return GARDEN_PLAY_BOUNDARY;
  roomBounds ??= makeRoomBounds();
  return roomBounds.get(space) ?? GARDEN_PLAY_BOUNDARY;
}
