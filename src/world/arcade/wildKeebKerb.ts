import type { CollisionWorld } from '../Collision';
import type { WildHabitat } from '../building/WildPets';
import { ownsKeebKerb } from '../building/shops/keebKerbPet';
import { KEEB_KERB_PET_BODY } from '../../art/models/pets';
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
 *   cabinets, the claw machine, the doorway, every spot in `arcadeStandSpots`,
 *   the claw machine's own among them) and of the live physics world, so a
 *   solid added to the room later is kept off without anybody remembering to
 *   say so here.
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
/**
 * How tall a body the physics world is asked about, metres. Keeb-Kerb stands
 * 1.033 m (`sizeKeebKerb`: the width cap makes it shorter than the standard
 * 1.46 m); asking to 1.5 m, over every pet's standard height, keeps it off a
 * low shelf it would fit under too, so the room never relies on its cap.
 */
const CREATURE_HEIGHT = 1.5;
/**
 * **How far over the floor its body is asked about from**, metres. The room's
 * floor carries its confetti 2 cm proud, in the same bake as the floor (the
 * shell, `arcadeRoomAssets.ts`): underfoot that is paint, not something in its
 * way, and a body asked about from the floor itself is in it. Nothing else
 * stands lower than the cabinets' plinths.
 */
const OVER_THE_CONFETTI = 0.04;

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

/** The last failure {@link askForWildKeebKerb} reported, so a retry window's repeats say it once. */
let reportedFailure: unknown = null;

/**
 * **Asks for the wild Keeb-Kerb's body** — the Artist's file, a lazy part
 * (`KEEB_KERB_PET_BODY`, `art/models/pets.ts`) — unless she has her Keeb-Kerb
 * already. The world asks once the arcade's room has loaded (she has come near
 * its door), so it is usually there before the iris opens; the room asks again
 * while she is in it, until it is.
 */
export function askForWildKeebKerb(): void {
  if (KEEB_KERB_PET_BODY.loaded || ownsKeebKerb(gameStore.get())) return;
  KEEB_KERB_PET_BODY.load().catch((error: unknown) => {
    if (error === reportedFailure) return;
    reportedFailure = error;
    console.error('Land of Good Places: no wild Keeb-Kerb in the arcade yet — its body did not load; asked for again while she is in there', error);
  });
}

/**
 * The arcade room as a habitat, asking the physics world — which holds the
 * room's walls and cabinets once it is furnished — whether a creature's body
 * stands clear on its floor (people aside: they move).
 */
export function arcadeHabitat(collision: CollisionWorld): WildHabitat {
  const physics = collision.physics;
  const clearAt = (x: number, z: number, radius: number): boolean => {
    if (!arcadeFloorClear(x, z, radius)) return false;
    return physics.standsClear({ radius, height: CREATURE_HEIGHT }, ARCADE_ORIGIN_X + x, ARCADE_FLOOR_Y + OVER_THE_CONFETTI, ARCADE_ORIGIN_Z + z, { people: false });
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
    population: () => {
      if (ownsKeebKerb(gameStore.get())) return 0;
      // Not until its body is here: the room asks, and it comes out once it is.
      if (!KEEB_KERB_PET_BODY.loaded) {
        askForWildKeebKerb();
        return 0;
      }
      return 1;
    },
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
