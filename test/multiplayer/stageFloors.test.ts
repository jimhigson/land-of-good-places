import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { segmentDistance } from '../../src/entities/parade/petFooting';
import { wayOffStage, type StageFloor } from '../../src/world/petInvite/invites';
import { joined, StageFloors } from '../../src/world/petInvite/stageFloors';
import type { World } from '../../src/world/World';

/**
 * **Two children's scenes at once each keep their floor.** Everybody who
 * keeps off a scene's floor remembers one floor: when both children asked a
 * pet in the same seconds the second floor took the first's place, and the
 * first scene to end gave the floor back for both.
 */

const A: StageFloor = { points: [0, 0, 4, 0], radius: 2 };
const B: StageFloor = { points: [100, 50, 100, 54, 104, 54], radius: 2 };
const into = new Vector3();

/** As the crowd and the wild pets ask (`wayOffStage`). */
const crowdOn = (floor: StageFloor, x: number, z: number): boolean => wayOffStage(floor, x, z, 0.3, into);
/** As her pets ask (`Parade.onStage`, its own few lines). */
const petsOn = (floor: StageFloor, x: number, z: number): boolean => {
  const { points, radius } = floor;
  for (let i = 0; i + 1 < points.length; i += 2) {
    const next = i + 3 < points.length ? i + 2 : i;
    if (segmentDistance(x, z, points[i]!, points[i + 1]!, points[next]!, points[next + 1]!) < radius + 0.3) return true;
  }
  return false;
};

describe('several scenes\' floors as one', () => {
  it('is the one floor itself where there is one, and nothing where there is none', () => {
    expect(joined([A])).toBe(A);
    expect(joined([null, B])).toBe(B);
    expect(joined([null, null])).toBeNull();
    expect(joined([])).toBeNull();
  });

  it.each([
    ['the crowd and the wild pets', crowdOn],
    ['her pets', petsOn],
  ])('%s: on either floor is on it, and between the two is not', (_who, on) => {
    // Seen red (the crowd's) without the "not a number" line in `wayOffStage`: "on the first: expected false to be true".
    const both = joined([A, B])!;
    expect(on(both, 2, 1), 'on the first').toBe(true);
    expect(on(both, 100, 52), 'on the second').toBe(true);
    expect(on(both, 103, 55), 'on the second, its last strip').toBe(true);
    // Halfway along a line from the end of the first to the start of the second: a strip there would be the fault.
    expect(on(both, 52, 25), 'between them').toBe(false);
    expect(on(both, 2, 9), 'beside the first').toBe(false);
    // And the way off the first is still square to it.
    if (on === crowdOn) {
      crowdOn(both, 2, 1);
      expect([into.x, into.z]).toEqual([0, 1]);
    }
  });

  it('a scene that ends gives back its own floor only', () => {
    // Seen red with each scene telling the keepers its own floor alone: "expected [ 100, 50, 100, 54, 104, 54 ] to deeply equal [ +0, +0, 4, +0, NaN, NaN, 100, …(5) ]".
    const told: (StageFloor | null)[] = [];
    const keeper = { keepOffStage: (floor: StageFloor | null) => told.push(floor), stageClear: true };
    const world = { players: { all: [{ parade: keeper }, { parade: keeper }] }, npcs: keeper, wildPets: [keeper] } as unknown as World;
    const floors = new StageFloors(world);
    floors.keep(0, A);
    expect(told.splice(0)).toEqual([A, A, A, A]);
    floors.keep(1, B);
    expect(told.at(-1)!.points).toEqual([0, 0, 4, 0, NaN, NaN, 100, 50, 100, 54, 104, 54]);
    floors.keep(0, null);
    expect(told.at(-1)).toBe(B);
    floors.keep(1, null);
    expect(told.at(-1)).toBeNull();
  });
});
