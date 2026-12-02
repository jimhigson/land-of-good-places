import { Vector3 } from 'three';
import type { CollisionWorld } from '../Collision';
import type { WildHabitat } from '../building/WildPets';
import { ownsKeebKerb } from '../building/shops/keebKerbPet';
import { gameStore } from '../../state';
import { ARCADE_FLOOR_Y, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z, ARCADE_ROOM_INNER_X, ARCADE_ROOM_INNER_Z, arcadeFloorClear } from './layout';

/**
 * **The wild Keeb-Kerb that wanders the arcade (#799).**
 *
 * Jim, 2 Dec 2026: *"The pet can be collected by catching it walking around
 * inside the arcade."* So this is a habitat for `WildPets`, the same class that
 * keeps the roof garden's bunnies: the same bursts, the same 80% flee, the same
 * tap and *"Catch it!"*, and catching it grants the same catalogue entry the
 * parade and the beds build (`keebKerbPet.ts`). What is the arcade's own:
 *
 * - **No burrows.** It is simply in the room, standing, and never leaves.
 * - **One, and none once she has it** ({@link ownsKeebKerb}): caught, the room
 *   never grows another — nor if she came by one another way.
 * - **It keeps off everything solid and everywhere she must stand**: every run
 *   it considers is asked of the room's plan ({@link arcadeFloorClear}: the
 *   cabinets, the doorway, every spot in `arcadeStandSpots`) and of the live
 *   `CollisionWorld`, so a solid added to the room later is kept off without
 *   anybody remembering to say so here.
 */

/** The floor's lattice the creature chooses destinations from, metres apart. */
const CELL = 0.5;
/** Steps along a run that are asked whether they are clear, metres apart: well under any patch it must miss. */
const RUN_STEP = 0.2;
/**
 * A little more room than its radius on every step of a run it considers: a
 * straight run asked at {@link RUN_STEP} could otherwise shave the corner of a
 * keep-out between two steps, by the chord's sagitta (under a centimetre at
 * these sizes). This is what makes "clear at every frame" true, not nearly.
 */
const RUN_MARGIN = 0.02;
/** How tall the creature stands, for the collision world's height-aware question. Keeb-Kerb is 1.46 m. */
const CREATURE_HEIGHT = 1.5;

/** Every lattice point on the room's floor that a body of no size could stand on: the cells a run may end at. */
function floorCells(): { x: number; z: number }[] {
  const cells: { x: number; z: number }[] = [];
  for (let x = -ARCADE_ROOM_INNER_X; x <= ARCADE_ROOM_INNER_X + 1e-9; x += CELL) {
    for (let z = -ARCADE_ROOM_INNER_Z; z <= ARCADE_ROOM_INNER_Z + 1e-9; z += CELL) {
      if (arcadeFloorClear(x, z, 0)) cells.push({ x, z });
    }
  }
  return cells;
}

/**
 * The arcade room as a habitat, asking `collision` — the park's one collision
 * world, which holds the room's walls and cabinets once it is furnished.
 */
export function arcadeHabitat(collision: CollisionWorld): WildHabitat {
  const probe = new Vector3();
  const clearAt = (x: number, z: number, radius: number): boolean => {
    if (!arcadeFloorClear(x, z, radius)) return false;
    probe.set(ARCADE_ORIGIN_X + x, ARCADE_FLOOR_Y, ARCADE_ORIGIN_Z + z);
    return collision.deepestSolidOverlap(probe, radius, 0, undefined, CREATURE_HEIGHT) === 0;
  };
  return {
    name: 'arcade',
    seed: 0x6b6b,
    originX: ARCADE_ORIGIN_X,
    originZ: ARCADE_ORIGIN_Z,
    cells: floorCells(),
    burrows: null,
    sinkDepth: 0,
    kinds: ['keebKerb'],
    population: () => (ownsKeebKerb(gameStore.get()) ? 0 : 1),
    clearRun: (fromX, fromZ, toX, toZ, radius) => {
      const length = Math.hypot(toX - fromX, toZ - fromZ);
      const steps = Math.max(1, Math.ceil(length / RUN_STEP));
      // From the first step on, not where it stands: a creature that finds
      // itself somewhere it should not be may always run out of it.
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        if (!clearAt(fromX + (toX - fromX) * t, fromZ + (toZ - fromZ) * t, radius + RUN_MARGIN)) return false;
      }
      return true;
    },
  };
}
