import type { HotelKit } from '../../art/models/hotelAssets';
import type { Group, Object3D } from 'three';
import * as kiosk from './shops/kiosk';
import * as fitouts from './shops/fitouts';
import { shirtsOnShow } from './shops/shirtsOnShow';
import type { Shops } from './shops/Shops';
import type { Physics } from '../../physics/Physics';
import type { PetTablePlace } from '../../entities/parade/ParadeMember';
import { CASTLE_TABLE_TOP, createCastleFeastProp, type FeastProp } from '../../art/models/castleAssets';
import type { ToyBalloons } from '../../art/models/balloons';
import { CastleFire } from './castleLighting';
import { dressCastle } from './castleDecor';
import { GreatHallBanquet } from './greatHallBanquet';
import {
  CASTLE_GREAT_HALL_DECK,
  greatHallPetPlaces,
  greatHallSeats,
  SIT_PICK_RADIUS,
  type GreatHallSeat,
} from './castleFurniture';
import { CASTLE_FLOORS, CASTLE_HALL, floorX, floorZ } from './floors';
import { BUILDING_BASE_Y, LIFT_SHAFT } from './layout';
import { BUILDING_FLOOR_HEIGHT } from '../../core/constants';
import { addCeiling } from '../ceilings';
import { interiorSlabHalf } from './Shell';
import { registerMarkedSolids } from './solidMarks';

/**
 * **The castle's interior, furnished** — the fire, the cloth and the clutter on
 * every storey, the great hall's banquet, and the solids all of it stands as —
 * fetched when she first walks in, not at boot.
 *
 * It is a lazy chunk (`world/interiors.ts`'s `CASTLE_INTERIOR`), the reptile
 * hall's shape (`reptileHouse/hall.ts`): `castle.glb` and every module that
 * measures it at load (`castleAssets.ts`'s `CASTLE_TABLE_TOP` and the rest,
 * `castleFurniture.ts`'s seating plan) come in with it, so a child who never
 * goes in pays for none of it. `Building` keeps the outside, the shell and its
 * walls, the lift, the shops' goods and keepers, the toilets, the trampoline, the deck benches
 * and planters (`dressing.ts`, which never touches the kit), the roof's
 * animals and the slide.
 *
 * Everything is solid the moment it exists: the banquet's tables and benches
 * and every prop `dressCastle` stood on a floor were marked solid where they
 * were drawn, and are made physics solids here, in the same call that builds
 * them. The door holds its iris shut until this has run
 * (`SpaceManager.changeToFurnished`), so she never stands in a storey before
 * its solids are there.
 */
/** The banquet's dishes, for the chips that offer them (`building/interactZones.ts`, `ui/thingIcon.ts`). */
export { createCastleFeastProp };

export interface CastleInteriorContent {
  /** Every torch, brazier and hearth — a per-frame life, so `Building` holds it. */
  readonly fire: CastleFire;
  /** The children eating at the great hall's banquet (#413). */
  readonly banquet: GreatHallBanquet;
  /** Every place at the banquet, taken and free alike (`greatHallSeats`). */
  readonly seats: readonly GreatHallSeat[];
  /** How close a tap must land to a blank place to mean it (`SIT_PICK_RADIUS`). */
  readonly seatPickRadius: number;
  /** Where the pets eat, in world metres (`greatHallPetPlaces`, mapped once). */
  readonly petTablePlaces: readonly PetTablePlace[];
  /** The dish she chose, built and stood on the table's measured top in front of `seat`. */
  feastDish(kind: FeastProp, seat: GreatHallSeat, reach: number): Object3D;
}

/**
 * Furnishes every storey's floor group (`Shell.floorGroups`, indexed by deck)
 * and makes what was stood there solid. Call inside the castle's
 * `physics.ownedBy`, as the rest of the building is built.
 */
export function furnishCastle(physics: Physics, floorGroups: readonly Group[], shops: Shops, toys: ToyBalloons, kit: HotelKit): CastleInteriorContent {
  const fire = new CastleFire();
  const banquet = new GreatHallBanquet();
  shops.furnish(kiosk, fitouts, toys);
  shops.shirts.furnish(kiosk.buildKiosk, shirtsOnShow);
  floorGroups.forEach((floor, deck) => {
    // Fire, cloth, paint and the things that reward looking twice (#376).
    fire.dress(deck, floor);
    dressCastle(deck, floor, kit);
    // After `dressCastle`, because the benches the diners sit on are placed
    // by it — `greatHallSeats` reads the same bench list, so a hall that laid
    // out no furniture seats nobody rather than seating people in mid-air.
    banquet.dress(deck, floor);
  });

  // **The banquet is solid** (#453) — Jim, having walked the hall: *"you can
  // walk straight through the tables — they should be solid."* — **and so is
  // everything the dressing stood on the floor** (17 Oct 2026): the crates in
  // the corners, the woodpile, the roof's troughs, the throne on its dais, the
  // armour on its plinths, the chest, the fireside bench. Each was marked
  // solid as it was drawn (`solidMarks.ts`), and a mark is registered once,
  // so the shell's own marks on these groups are not added again (#891).
  for (const floor of floorGroups) registerMarkedSolids(physics, floor);

  // **A ceiling over every roofed storey** (Jim, 10 Dec 2026), from the slab's own extent and the lift alcove that hangs off its west wall;
  // the storey's walls are `BUILDING_FLOOR_HEIGHT` tall. The roof garden is open air and keeps its guard (`Shell.addRoofGuard`).
  const slab = interiorSlabHalf();
  for (const floor of CASTLE_FLOORS) {
    if (!floor.roofed) continue;
    addCeiling(physics, {
      space: `the castle's ${floor.name.replace(/^The /, '').toLowerCase()}`,
      minX: floorX(floor, Math.min(-slab.x, LIFT_SHAFT.minX)),
      maxX: floorX(floor, slab.x),
      minZ: floorZ(floor, -slab.z),
      maxZ: floorZ(floor, slab.z),
      floorY: BUILDING_BASE_Y,
      wallTop: BUILDING_FLOOR_HEIGHT,
    });
  }

  return {
    fire,
    banquet,
    seats: greatHallSeats(CASTLE_GREAT_HALL_DECK),
    seatPickRadius: SIT_PICK_RADIUS,
    petTablePlaces: greatHallPetPlaces(CASTLE_GREAT_HALL_DECK).map((place) => ({
      x: floorX(CASTLE_HALL, place.x),
      y: BUILDING_BASE_Y,
      z: floorZ(CASTLE_HALL, place.z),
      facing: place.facing,
    })),
    feastDish(kind, seat, reach) {
      const dish = createCastleFeastProp(kind);
      // On the table's measured top, `reach` towards it from her seat — which
      // is where she is looking, because `seat.yaw` is the way she turned to
      // sit down.
      dish.root.position.set(
        seat.x + Math.sin(seat.yaw) * reach,
        CASTLE_TABLE_TOP,
        seat.z + Math.cos(seat.yaw) * reach,
      );
      return dish.root;
    },
  };
}
