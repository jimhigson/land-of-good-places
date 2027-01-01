import { describe, expect, it } from 'vitest';
import { FIND_BODY_HEIGHT, findTarget, TargetFinder, type Findable, type FindTarget, type FindWays } from '../../src/game/session/findTarget';
import { SPACE_GARDEN } from '../../src/world/spaces';

const HOTEL = 'hotel.lobby';
const SUITE = 'hotel.suite';
const LIBRARY = 'library';

const child = (space: string, x: number, y: number, z: number): Findable => ({ space, position: { x, y, z } });

/** A park with a front door outside every building but the Reptile House, and a door in every room. */
function ways(log: string[] = []): FindWays {
  return {
    wayOut: (space) => {
      log.push(`wayOut ${space}`);
      if (space === 'reptileHouse') return null;
      return space.startsWith('hotel') ? { x: 40, y: 2, z: 12 } : { x: -30, y: 1, z: 8 };
    },
    doorToward: (from, to) => {
      log.push(`doorToward ${from} ${to}`);
      if (from === 'reptileHouse.forecourt') return null;
      return from === SUITE ? { x: 900, y: 0, z: 601 } : { x: 700, y: 0, z: 605 };
    },
  };
}

const out = (): FindTarget => ({ x: NaN, y: NaN, z: NaN, kind: 'child' });

describe('findTarget', () => {
  const table: { name: string; me: Findable; her: Findable; want: Partial<FindTarget> | null }[] = [
    { name: 'both in the park: her, a metre up', me: child(SPACE_GARDEN, 0, 0, 0), her: child(SPACE_GARDEN, 50, 3, -20), want: { x: 50, y: 3 + FIND_BODY_HEIGHT, z: -20, kind: 'child' } },
    { name: 'both in the same room: her', me: child(HOTEL, 700, 0, 600), her: child(HOTEL, 704, 0, 598), want: { x: 704, y: FIND_BODY_HEIGHT, z: 598, kind: 'child' } },
    { name: 'I am in the park, she is in the hotel: its front door, park side', me: child(SPACE_GARDEN, 0, 0, 0), her: child(HOTEL, 700, 0, 600), want: { x: 40, y: 2 + FIND_BODY_HEIGHT, z: 12, kind: 'door' } },
    { name: 'I am in the park, she is upstairs in the hotel: the same front door', me: child(SPACE_GARDEN, 0, 0, 0), her: child(SUITE, 900, 0, 600), want: { x: 40, y: 2 + FIND_BODY_HEIGHT, z: 12, kind: 'door' } },
    { name: 'I am in a room, she is in the park: the way out of my room', me: child(HOTEL, 700, 0, 600), her: child(SPACE_GARDEN, 0, 0, 0), want: { x: 700, y: FIND_BODY_HEIGHT, z: 605, kind: 'door' } },
    { name: 'different buildings: the way out of mine, not the door of hers', me: child(SUITE, 900, 0, 600), her: child(LIBRARY, -600, 0, 0), want: { x: 900, y: FIND_BODY_HEIGHT, z: 601, kind: 'door' } },
    { name: 'no door known outside her building: nothing', me: child(SPACE_GARDEN, 0, 0, 0), her: child('reptileHouse', 0, 0, 900), want: null },
    { name: 'no door known in my room: nothing', me: child('reptileHouse.forecourt', 0, 0, 900), her: child(SPACE_GARDEN, 0, 0, 0), want: null },
  ];

  for (const row of table) {
    it(row.name, () => {
      const got = findTarget(row.me, row.her, ways(), out());
      if (row.want === null) expect(got).toBeNull();
      else expect(got).toMatchObject(row.want);
    });
  }

  it('in the same space no door is asked after at all', () => {
    const log: string[] = [];
    findTarget(child(SPACE_GARDEN, 0, 0, 0), child(SPACE_GARDEN, 5, 0, 5), ways(log), out());
    expect(log).toEqual([]);
  });
});

describe('TargetFinder', () => {
  it('asks after a door once for as long as the two stay in their spaces, and again when either changes', () => {
    const log: string[] = [];
    const finder = new TargetFinder(ways(log));
    const me = { space: SPACE_GARDEN, position: { x: 0, y: 0, z: 0 } };
    const her = { space: HOTEL, position: { x: 700, y: 0, z: 600 } };
    for (let frame = 0; frame < 50; frame += 1) {
      her.position.x += 0.1;
      expect(finder.find(me, her)).toMatchObject({ x: 40, z: 12, kind: 'door' });
    }
    expect(log).toEqual([`wayOut ${HOTEL}`]);
    her.space = SUITE;
    finder.find(me, her);
    expect(log).toEqual([`wayOut ${HOTEL}`, `wayOut ${SUITE}`]);
    me.space = LIBRARY;
    expect(finder.find(me, her)).toMatchObject({ x: 700, z: 605, kind: 'door' });
    finder.find(me, her);
    expect(log).toEqual([`wayOut ${HOTEL}`, `wayOut ${SUITE}`, `doorToward ${LIBRARY} ${SUITE}`]);
    // Together again: she herself, as she moves, and nothing asked of the park.
    her.space = LIBRARY;
    her.position.x = -600;
    expect(finder.find(me, her)).toMatchObject({ x: -600, kind: 'child' });
    expect(log.length).toBe(3);
  });

  it('a door that is not known is remembered as not known, not asked after every frame', () => {
    const log: string[] = [];
    const finder = new TargetFinder(ways(log));
    const me = child(SPACE_GARDEN, 0, 0, 0);
    const her = child('reptileHouse', 0, 0, 900);
    for (let frame = 0; frame < 10; frame += 1) expect(finder.find(me, her)).toBeNull();
    expect(log).toEqual(['wayOut reptileHouse']);
  });
});
