import { arcadeExitBand } from './arcade/shell';
import { castleExitBand } from './building/Building';
import { CASTLE_MALL, castleFloorFor, floorX, floorZ } from './building/floors';
import { LIFT_DOOR_Z, LIFT_STAND_X } from './building/layout';
import { hotelDoorBands, LOBBY, roomFor, SUITE, CORRIDOR } from './hotel/layout';
import { libraryExitBand } from './library/shell';
import { penguinExitBand } from './penguinHouse/shell';
import { planetariumExitBand } from './planetarium/shell';
import { reptileExitBand } from './reptileHouse/shell';
import { SPACE_ARCADE, SPACE_LIBRARY, SPACE_PENGUIN_HOUSE, SPACE_PLANETARIUM, SPACE_REPTILE_HOUSE, type SpaceId } from './spaces';
import { localToWorld } from './spaceOrigins';
import type { PortalBand } from './tapSpacing';

/** Somewhere in a room to walk to: world metres, on its floor. */
export interface DoorSpot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The doorway's own trigger band the spot is the middle of, or null for a lift she stands at. */
  readonly band: PortalBand | null;
}

/**
 * **The doorway of the room `from` that leads towards `to`**: where a child
 * in one room walks to reach a child who is somewhere else. What the badge
 * at the edge of her half points at indoors (Jim, 1 Jan 2027: *"Indoors the
 * arrow points at the door of the building she is in"*).
 *
 * Every spot is the middle of a band its own room already publishes and its
 * own trigger already walks (each building's exit band, `hotelDoorBands`),
 * or the castle lift's own stand spot. Nothing here places a door, and none
 * is moved.
 *
 * How the rooms join, as their owners have them:
 *
 * - A building of one room (Reptile House, Library, arcade, planetarium,
 *   Penguin House): its exit.
 * - The castle: the mall's way out is its front door; every floor is joined
 *   to the others by the lift, so from a floor above the way is the lift,
 *   and from the mall to a child upstairs it is the lift too.
 * - The hotel: the lobby's way out is its front door; the suite's only door
 *   is to the corridor; every other room is joined to the rest by the lift,
 *   but for the corridor's door into the suite when that is where she is.
 *
 * Null where no door is known (the garden, the Reptile House's forecourt, a
 * space nobody owns): never a guess.
 */
export function doorToward(from: SpaceId, to: SpaceId): DoorSpot | null {
  const floor = castleFloorFor(from);
  if (floor) {
    if (floor === CASTLE_MALL && !castleFloorFor(to)) return middleOf(castleExitBand(), from);
    const x = floorX(floor, LIFT_STAND_X);
    const z = floorZ(floor, LIFT_DOOR_Z);
    return { x, y: floorHeight(from, x, z), z, band: null };
  }
  const room = roomFor(from);
  if (room) {
    const bands = hotelDoorBands(room);
    const there = roomFor(to);
    const wanted =
      room === SUITE ? 'corridor-door' : room === CORRIDOR && there === SUITE ? 'suite-door' : room === LOBBY && !there ? 'exit' : 'lift';
    const band = bands.find((one) => one.kind === wanted);
    return band ? middleOf(band, from) : null;
  }
  const band = exitOf(from);
  return band ? middleOf(band, from) : null;
}

/** The exit of a building that is one room, by that room's own owner. */
function exitOf(space: SpaceId): PortalBand | null {
  if (space === SPACE_REPTILE_HOUSE) return reptileExitBand();
  if (space === SPACE_LIBRARY) return libraryExitBand();
  if (space === SPACE_ARCADE) return arcadeExitBand();
  if (space === SPACE_PLANETARIUM) return planetariumExitBand();
  if (space === SPACE_PENGUIN_HOUSE) return penguinExitBand();
  return null;
}

function middleOf(band: PortalBand, space: SpaceId): DoorSpot {
  return { x: band.centreX, y: floorHeight(space, band.centreX, band.centreZ), z: band.centreZ, band };
}

/** The room's own floor: the interiors are flat plates far off across the planet, and only the height is asked (as `Player`'s own put-down asks it). */
function floorHeight(space: SpaceId, x: number, z: number): number {
  return localToWorld(space, x, 0, z)?.y ?? 0;
}
