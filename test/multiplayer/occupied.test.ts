import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { FramePlayer } from '../../src/core/types';
import { HOTEL_LOBBY_Z, HOTEL_ORIGIN_X } from '../../src/core/constants';
import { occupiedSpaces, spaceStem, stemIn } from '../../src/world/occupied';
import * as spaces from '../../src/world/spaces';

/** The names `World` hands `DrawnSpaces.register` (its register block): every space is drawn from one of them. */
const REGISTERED_STEMS = ['garden', 'castle', 'hotel', 'reptileHouse', 'library', 'arcade', 'planetarium', 'penguinHouse'];

/** Every space id `spaces.ts` exports a name for. */
const EVERY_SPACE = Object.entries(spaces)
  .filter(([name, value]) => name.startsWith('SPACE_') && typeof value === 'string')
  .map(([, value]) => value as string);

function player(index: number, x: number, z: number): FramePlayer {
  return { index, position: new Vector3(x, 0, z), controls: {} as FramePlayer['controls'], space: spaces.spaceAt(x, z) };
}

describe('the occupied spaces', () => {
  it('with one player are exactly the space she stands in', () => {
    const out = new Set<string>(['left over']);
    for (const [x, z] of [[0, 0], [HOTEL_ORIGIN_X, HOTEL_LOBBY_Z], [3, -40]] as const) {
      const got = occupiedSpaces(undefined, { x, z }, out);
      expect(got).toBe(out);
      expect([...got]).toEqual([spaces.spaceAt(x, z)]);
      expect([...occupiedSpaces(null, { x, z }, out)]).toEqual([spaces.spaceAt(x, z)]);
    }
    expect(spaces.spaceAt(HOTEL_ORIGIN_X, HOTEL_LOBBY_Z)).toBe(spaces.SPACE_HOTEL_LOBBY);
  });

  it('with two are both theirs, player one from her position', () => {
    const one = player(0, HOTEL_ORIGIN_X, HOTEL_LOBBY_Z);
    const two = player(1, 2, 2);
    const out = occupiedSpaces([one, two], one.position, new Set());
    expect([...out].sort()).toEqual([spaces.SPACE_GARDEN, spaces.SPACE_HOTEL_LOBBY].sort());
    expect(stemIn(out, 'hotel')).toBe(true);
    expect(stemIn(out, 'garden')).toBe(true);
    expect(stemIn(out, 'castle')).toBe(false);
    // A stem is a whole name: `hot` is not `hotel`, and `hotel` is not `hotelier.x`.
    expect(stemIn(out, 'hot')).toBe(false);
    expect(stemIn(new Set(['hotelier.lobby']), 'hotel')).toBe(false);
  });

  it('every space is drawn from a registered stem', () => {
    // Counted a second way: the file names at least the garden, three castle floors, six hotel rooms and seven more.
    expect(EVERY_SPACE.length).toBeGreaterThanOrEqual(16);
    for (const space of EVERY_SPACE) expect(REGISTERED_STEMS, space).toContain(spaceStem(space));
    expect(spaceStem('castle.mall')).toBe('castle');
    expect(spaceStem('hotel.ocean')).toBe('hotel');
    expect(spaceStem('reptileHouse.forecourt')).toBe('reptileHouse');
    expect(spaceStem('garden')).toBe('garden');
  });
});
