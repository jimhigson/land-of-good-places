import type { Physics } from '../../physics/Physics';
import type { InteriorControls } from '../building/Building';
import type { HallContext } from './context';
import { ReptileProps } from './props';
import { Exhibits } from './exhibits';
import { Planting } from './planting';
import { paintPaths } from './floorPaint';
import { ReptileStall } from './stall';
import { TortoiseRide } from './tortoiseRide';
import { addCeiling } from '../ceilings';
import { REPTILE_FLOOR_APRON, REPTILE_RIB_SOLID } from './shell';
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
  const ride = new TortoiseRide(context.root, context.creatures, props, controls);
  props.assertClear();
  addHallCeiling(physics);
  return { props, exhibits, stall, ride };
}

/**
 * **The hall's ceiling** (Jim, 10 Dec 2026: *"I think having a ceiling in all rooms solves this and others (not rendered)"*), from `ceilings.ts`
 * like every other room's, over its floor plate and so over its walls, from its own layout. It is the one room whose slab cannot stand under
 * everything drawn over it: its three greenhouse ribs crown 2.9 m over the walls, higher than the wall rule lets a slab stand
 * (`ceilingWallBound`: a wall top and her height, less a hat's clearance). The ribs are named as out of her reach, so the slab passes through
 * them, and it stands as high as the wall rule allows because she walks up Noodle's coils, which a slab at furniture's reach would be a hat's
 * bump for. `check:solids`' ceiling clause measures both: her hat over every place the census stood her, against the slab.
 */
function addHallCeiling(physics: Physics): void {
  const reachX = REPTILE_HALF_X + REPTILE_FLOOR_APRON;
  const reachZ = REPTILE_HALF_Z + REPTILE_FLOOR_APRON;
  addCeiling(physics, {
    space: "the reptile house's hall",
    minX: REPTILE_HOUSE_ORIGIN_X - reachX,
    maxX: REPTILE_HOUSE_ORIGIN_X + reachX,
    minZ: REPTILE_HOUSE_ORIGIN_Z - reachZ,
    maxZ: REPTILE_HOUSE_ORIGIN_Z + reachZ,
    floorY: REPTILE_HOUSE_FLOOR_Y,
    wallTop: REPTILE_WALL_HEIGHT,
    asHighAsAllowed: "she walks up Noodle's coils, taller than furniture one jump high",
    outOfReach: [
      {
        what: REPTILE_RIB_SOLID,
        why: "a greenhouse rib arches over the hall to the height of its crown; the part of it inside the slab is over her hat's highest reach from any place she can stand (check:solids' ceiling clause)",
      },
    ],
  });
}
