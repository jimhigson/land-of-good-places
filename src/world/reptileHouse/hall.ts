import type { Physics } from '../../physics/Physics';
import type { InteriorControls } from '../building/Building';
import type { HallContext } from './context';
import { ReptileProps } from './props';
import { Exhibits } from './exhibits';
import { Planting } from './planting';
import { paintPaths } from './floorPaint';
import { ReptileStall } from './stall';
import { TortoiseRide } from './tortoiseRide';
import { addTallWalls, rectangleRuns } from '../tallWalls';
import { WALL_HALF_DEPTH } from '../hotel/layout';
import { REPTILE_HALF_X, REPTILE_HALF_Z, REPTILE_HOUSE_FLOOR_Y, REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z, REPTILE_WALL_HEIGHT } from './layout';

/**
 * **The Reptile House's hall, furnished** — every case, enclosure, plant, path,
 * the stall and the tortoise — fetched when she first walks in, not at boot.
 *
 * It is a lazy chunk (`world/interiors.ts`'s `REPTILE_HALL`): the four kits it
 * is drawn from (cases, plants, Noodle, the stall) are most of a megabyte, and
 * a child who never goes in has no use for any of it. `ReptileHouse` keeps the
 * outside, the hall's shell and its lights, and the exhibit camera; this builds
 * what goes on the floor, in the order it always was built.
 *
 * Everything here is solid the moment it exists: `ReptileProps` makes every
 * drawing solid as it places it, and `assertClear` refuses a footprint on any
 * spot she must be able to stand on. The door holds its iris
 * shut until this has run (`SpaceManager.changeToFurnished`), so she never
 * stands in the hall before its solids are there.
 */
export interface ReptileHallContent {
  readonly props: ReptileProps;
  readonly exhibits: Exhibits;
  readonly stall: ReptileStall;
  readonly ride: TortoiseRide;
}

/**
 * Furnishes the hall. `context` minus `props`, which is made here: everything
 * the hall's floor is built from comes from this chunk.
 */
export function furnishReptileHall(
  physics: Physics,
  controls: InteriorControls,
  context: Omit<HallContext, 'props'>,
): ReptileHallContent {
  const props = new ReptileProps(physics);
  const ctx: HallContext = { ...context, props };
  const exhibits = new Exhibits(ctx);
  new Planting(ctx);
  paintPaths(ctx);
  const stall = new ReptileStall(ctx);
  const ride = new TortoiseRide(context.root, props, controls);
  props.assertClear();
  addHallTallWalls(physics);
  return { props, exhibits, stall, ride };
}

/**
 * **The hall's walls, gone on up** (Jim, 10 Dec 2026: *"let's say that the walls are very tall then, and only the bottom part is rendered, and no
 * ceiling"*), from `tallWalls.ts` like every other room's, over the four walls' lines — the south wall's doorway in its line, so the way out
 * keeps its wall over it. The three greenhouse ribs arch inside them, to the height of the highest solid in the hall: the walls stand a child's
 * reach over that.
 */
function addHallTallWalls(physics: Physics): void {
  addTallWalls(physics, {
    space: "the reptile house's hall",
    runs: rectangleRuns(REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z, REPTILE_HALF_X, REPTILE_HALF_Z, WALL_HALF_DEPTH),
    floorY: REPTILE_HOUSE_FLOOR_Y,
    wallTop: REPTILE_WALL_HEIGHT,
  });
}
