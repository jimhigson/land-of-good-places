import { beforeAll, describe, expect, it } from 'vitest';
import type { CastleFloor } from '../../src/world/building/floors';
import type { DoorSpot } from '../../src/world/doorToward';
import type { HotelDoorBand, HotelRoom } from '../../src/world/hotel/layout';
import type { SpaceId } from '../../src/world/spaces';
import type { PortalBand } from '../../src/world/tapSpacing';

// The doors are the built park's own: the park's file first, then the modules that read it
// (a static import would load them before it, `test/multiplayer/playerSessions.test.ts`).
let CASTLE_FLOORS: readonly CastleFloor[];
let CASTLE_MALL: CastleFloor;
let floorX: (floor: CastleFloor, x: number) => number;
let floorZ: (floor: CastleFloor, z: number) => number;
let LIFT_DOOR_Z: number;
let LIFT_STAND_X: number;
let castleExitBand: () => PortalBand;
let doorToward: (from: SpaceId, to: SpaceId) => DoorSpot | null;
let CORRIDOR: HotelRoom;
let LOBBY: HotelRoom;
let SUITE: HotelRoom;
let ROOMS: readonly HotelRoom[];
let hotelDoorBands: (room: HotelRoom) => HotelDoorBand[];
let arcadeExitBand: () => PortalBand;
let libraryExitBand: () => PortalBand;
let penguinExitBand: () => PortalBand;
let planetariumExitBand: () => PortalBand;
let reptileExitBand: () => PortalBand;
let spaceAt: (x: number, z: number) => SpaceId;
let bandContains: (band: PortalBand, x: number, z: number) => boolean;
const SPACE_GARDEN = 'garden';
const SPACE_LIBRARY = 'library';
const SPACE_ARCADE = 'arcade';
const SPACE_PLANETARIUM = 'planetarium';
const SPACE_PENGUIN_HOUSE = 'penguinHouse';
const SPACE_REPTILE_HOUSE = 'reptileHouse';
const SPACE_REPTILE_FORECOURT = 'reptileHouse.forecourt';

beforeAll(async () => {
  const BUILT_PARKS = '../../scripts/lib/builtParks.mts';
  const { builtParkFileOf } = (await import(/* @vite-ignore */ BUILT_PARKS)) as {
    builtParkFileOf: (root: string, seed: number, env: Readonly<Record<string, string | undefined>>) => unknown;
  };
  (globalThis as { __LGP_RESOLVE_PARK_FILE__?: (seed: number) => unknown }).__LGP_RESOLVE_PARK_FILE__ = (asked) =>
    builtParkFileOf(new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), asked, process.env);
  const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';
  await import(/* @vite-ignore */ HEADLESS_CANVAS);
  ({ CASTLE_FLOORS, CASTLE_MALL, floorX, floorZ } = await import('../../src/world/building/floors'));
  ({ LIFT_DOOR_Z, LIFT_STAND_X } = await import('../../src/world/building/layout'));
  ({ castleExitBand } = await import('../../src/world/building/Building'));
  ({ doorToward } = await import('../../src/world/doorToward'));
  ({ CORRIDOR, LOBBY, SUITE, ROOMS, hotelDoorBands } = await import('../../src/world/hotel/layout'));
  ({ arcadeExitBand } = await import('../../src/world/arcade/shell'));
  ({ libraryExitBand } = await import('../../src/world/library/shell'));
  ({ penguinExitBand } = await import('../../src/world/penguinHouse/shell'));
  ({ planetariumExitBand } = await import('../../src/world/planetarium/shell'));
  ({ reptileExitBand } = await import('../../src/world/reptileHouse/shell'));
  ({ spaceAt } = await import('../../src/world/spaces'));
  ({ bandContains } = await import('../../src/world/tapSpacing'));
  // The names this file spells out are the owners' own.
  const spaces = await import('../../src/world/spaces');
  expect([SPACE_GARDEN, SPACE_LIBRARY, SPACE_ARCADE, SPACE_PLANETARIUM, SPACE_PENGUIN_HOUSE, SPACE_REPTILE_HOUSE, SPACE_REPTILE_FORECOURT]).toEqual([
    spaces.SPACE_GARDEN,
    spaces.SPACE_LIBRARY,
    spaces.SPACE_ARCADE,
    spaces.SPACE_PLANETARIUM,
    spaces.SPACE_PENGUIN_HOUSE,
    spaces.SPACE_REPTILE_HOUSE,
    spaces.SPACE_REPTILE_FORECOURT,
  ]);
}, 120_000);

/** Every room a child can be in, with the doorways its own building publishes for it. */
function rooms(): { space: SpaceId; bands: PortalBand[]; lift: { x: number; z: number } | null }[] {
  const list: { space: SpaceId; bands: PortalBand[]; lift: { x: number; z: number } | null }[] = [];
  for (const floor of CASTLE_FLOORS) {
    list.push({ space: floor.space, bands: floor === CASTLE_MALL ? [castleExitBand()] : [], lift: { x: floorX(floor, LIFT_STAND_X), z: floorZ(floor, LIFT_DOOR_Z) } });
  }
  for (const room of ROOMS) list.push({ space: room.space, bands: hotelDoorBands(room), lift: null });
  list.push({ space: SPACE_REPTILE_HOUSE, bands: [reptileExitBand()], lift: null });
  list.push({ space: SPACE_LIBRARY, bands: [libraryExitBand()], lift: null });
  list.push({ space: SPACE_ARCADE, bands: [arcadeExitBand()], lift: null });
  list.push({ space: SPACE_PLANETARIUM, bands: [planetariumExitBand()], lift: null });
  list.push({ space: SPACE_PENGUIN_HOUSE, bands: [penguinExitBand()], lift: null });
  return list;
}

/** What is wrong with `spot` as a door of `room`, or null. `nudge` moves the spot first: the control. */
function fault(room: ReturnType<typeof rooms>[number], spot: DoorSpot | null, nudge = 0): string | null {
  if (!spot) return 'no door';
  const x = spot.x + nudge;
  const { z } = spot;
  if (spaceAt(x, z) !== room.space) return `the spot is in ${spaceAt(x, z)}`;
  const inBand = room.bands.some((band) => bandContains(band, x, z));
  const atLift = room.lift !== null && Math.hypot(room.lift.x - x, room.lift.z - z) < 0.01;
  if (!inBand && !atLift) return 'the spot is in none of the room\'s own doorways, nor at its lift';
  // The castle's floor height is decided as the park is built (`BUILDING_BASE_Y`), and no park is built here.
  if (!Number.isFinite(spot.y) && room.lift === null) return 'no height';
  return null;
}

describe('doorToward', () => {
  it('from every room, towards the park: a spot in that room, in one of its own doorways', () => {
    const all = rooms();
    process.stderr.write(`[doorToward] ${all.length} rooms; the height of a spot is checked in ${all.filter((room) => room.lift === null).length} of them (not the castle's ${CASTLE_FLOORS.length}: its floor is put at a height only when a park is built)\n`);
    expect(all.length).toBe(CASTLE_FLOORS.length + ROOMS.length + 5);
    for (const room of all) {
      expect(`${room.space}: ${fault(room, doorToward(room.space, SPACE_GARDEN))}`).toBe(`${room.space}: null`);
    }
  });

  it('the control: the same spots moved 4 m are caught', () => {
    const caught = rooms().filter((room) => fault(room, doorToward(room.space, SPACE_GARDEN), 4) !== null);
    // Every one but a doorway wide enough to hold a spot 4 m off its middle.
    process.stderr.write(`[doorToward] moved 4 m: ${caught.length} of ${rooms().length} rooms caught\n`);
    expect(caught.length).toBeGreaterThanOrEqual(rooms().length - 2);
  });

  it('from every room towards every other: always a spot in the room asked from', () => {
    const all = rooms();
    for (const from of all) {
      for (const to of all) {
        if (from === to) continue;
        expect(`${from.space} -> ${to.space}: ${fault(from, doorToward(from.space, to.space))}`).toBe(`${from.space} -> ${to.space}: null`);
      }
    }
  });

  it('the hotel: the lobby leads out by its front door and up by its lift; the suite only by its own door', () => {
    const kindAt = (room: HotelRoom, spot: DoorSpot | null): string | undefined => hotelDoorBands(room).find((band) => spot !== null && band.centreX === spot.x && band.centreZ === spot.z)?.kind;
    expect(kindAt(LOBBY, doorToward(LOBBY.space, SPACE_GARDEN))).toBe('exit');
    expect(kindAt(LOBBY, doorToward(LOBBY.space, SPACE_LIBRARY))).toBe('exit');
    expect(kindAt(LOBBY, doorToward(LOBBY.space, SUITE.space))).toBe('lift');
    expect(kindAt(CORRIDOR, doorToward(CORRIDOR.space, SUITE.space))).toBe('suite-door');
    expect(kindAt(CORRIDOR, doorToward(CORRIDOR.space, LOBBY.space))).toBe('lift');
    expect(kindAt(SUITE, doorToward(SUITE.space, SPACE_GARDEN))).toBe('corridor-door');
    expect(kindAt(SUITE, doorToward(SUITE.space, CORRIDOR.space))).toBe('corridor-door');
  });

  it('the castle: the mall leads out by its front door and up by the lift; a floor above only by the lift', () => {
    const exit = castleExitBand();
    const out = doorToward(CASTLE_MALL.space, SPACE_GARDEN);
    expect(out?.band).toEqual(exit);
    const up = doorToward(CASTLE_MALL.space, CASTLE_FLOORS[2]!.space);
    expect(up?.band).toBeNull();
    expect(up?.x).toBeCloseTo(floorX(CASTLE_MALL, LIFT_STAND_X), 6);
    const down = doorToward(CASTLE_FLOORS[2]!.space, SPACE_GARDEN);
    expect(down?.band).toBeNull();
    expect(down?.x).toBeCloseTo(floorX(CASTLE_FLOORS[2]!, LIFT_STAND_X), 6);
  });

  it('where no door is known there is none: the garden, the forecourt, a space nobody owns', () => {
    expect(doorToward(SPACE_GARDEN, SPACE_LIBRARY)).toBeNull();
    expect(doorToward(SPACE_REPTILE_FORECOURT, SPACE_GARDEN)).toBeNull();
    expect(doorToward('nowhere' as SpaceId, SPACE_GARDEN)).toBeNull();
  });
});
