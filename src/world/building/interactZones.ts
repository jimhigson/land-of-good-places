import type { Object3D } from 'three';
import {
  PRIMARY_ACTION,
  pressAction,
  pressZone,
  takenChip,
  type InteractZone,
  type ZoneAction,
} from '../interact';
import type { FeastProp } from '../../art/models/castleAssets';
import type { GreatHallSeat } from './castleFurniture';
import type { FloorInfo } from './liftRide';
import { ROOF_SLIDE_STEPS, stepsWalk } from '../slide/steps';
import { CASTLE_DOORMAT_LOCAL } from './frontDoor';
import {
  BUILDING_BASE_Y,
  GROWN_UP_X,
  GROWN_UP_Z,
  LIFT_DOOR_Z,
  LIFT_PICK_X,
  LIFT_STAND_X,
  SHOP_PICK_RADIUS,
  SHOP_SCALE,
  SHIRT_STALL,
  MALL_STALLS,
  TOILET_DECK,
  TOILET_STAND_X,
  TOILET_STAND_Z,
  TRAMPOLINE_RADIUS,
  TRAMPOLINE_X,
  TRAMPOLINE_Z,
  deckY,
  facadeX,
  facadeZ,
  shopLocalToBuilding,
  worldX,
  worldZ,
} from './layout';
import { highlightObject } from '../highlight';
import { SHOP_STAND_Z } from './shops/Shops';
import { COUNTER_Z } from './shops/stallSizes';
import { SHOP_ITEMS } from './shops/catalogue';
import { catalogueThing, livePicture, type IconThing, type ModelThing } from '../../ui/thingIcon';
import { CASTLE_INTERIOR } from '../interiors';
import { TOILET_THING } from './Toilets';
import { LIFT_THING } from '../lift/LiftAlcove';
import { BUILDING_HALF_Z } from '../../core/constants';
import { CASTLE_FLOORS, CASTLE_HALL, CASTLE_ROOF, floorX, floorZ } from './floors';
import type { IconName } from '../../core/icons';
import type { Actor } from '../players';

/**
 * Everything in the building a finger can point at.
 *
 * See `world/interact.ts` for why these exist. The numbers all come from
 * `layout.ts`, so a tap target can never drift away from the thing it names.
 *
 * Almost all of these are in the building's *own* space, hundreds of metres from
 * the park. Exactly one is not — the facade's front door out in the garden,
 * which is how you get in. Zones are picked by world position, so the two sets
 * can never be mistaken for one another.
 */

/**
 * **What is on the menu at the banquet** — #449's "the action to sit and eat".
 *
 * The castle's own laid meal, `FEAST_PROPS`, rather than a new list of foods:
 * a roast, a pie and a loaf are already on that table in front of her, so
 * these chips name things she can see. `'goblet'` is left off — a goblet is a
 * drink, and "Have a goblet" as an *eat* chip is the kind of near-miss a
 * six-year-old notices.
 *
 * The hotel breakfast room's `BREAKFASTS` is the shape this copies: a small
 * closed list of nameable things, each with its own glyph, offered as a row of
 * chips once she is sitting down.
 */
const FEAST_FOODS: readonly { kind: FeastProp; label: string; glyph: IconName; thing: ModelThing }[] = [
  { kind: 'roast', label: 'Big roast dinner', glyph: 'bowl', thing: feastThing('roast') },
  { kind: 'pie', label: 'A whole pie', glyph: 'bowl', thing: feastThing('pie') },
  { kind: 'loaf', label: 'Warm bread', glyph: 'bowl', thing: feastThing('loaf') },
];

/**
 * A feast chip's picture: the very dish on the table (`ui/thingIcon.ts`),
 * from the castle's own chunk — so until the castle is furnished, the emoji.
 */
function feastThing(kind: FeastProp): ModelThing {
  return {
    kind: 'model',
    id: `castle:feast:${kind}`,
    body: CASTLE_INTERIOR,
    build: () => CASTLE_INTERIOR.loaded?.createCastleFeastProp(kind) ?? null,
    view: { yaw: 0.4, pitch: 0.5 },
  };
}

export interface BuildingZoneState {
  /** The grown-up on the roof, as he stands — the "Ask them along" chip's picture. */
  readonly grownUp: Object3D;
  /**
   * She is inside, on some deck. The way in is then not offered: the hotel,
   * the library and the Reptile House all drop their door's zone while she is
   * in them, and a map pick on the castle from its own roof took her out,
   * walked her to the door and in again onto the mall (#794 review).
   */
  readonly inside: boolean;
  /** Current top surface of the trampoline pad, in world units. */
  readonly trampolineSurfaceY: number;
  /** What is drawn of a stall, of a floor's lift doors, and of the toilet: {@link InteractZone.outline}. */
  shopFront(unitId: string): Object3D;
  /** Her visit to it is only just over: not on offer yet (`StallView.resting`). */
  shopRests(unitId: string): boolean;
  /** Another child is looking into it: the faint chip that says whose turn it is, or null while it is free for `by`. */
  shopTaken(unitId: string, by?: Actor): readonly ZoneAction[] | null;
  liftDoors(floor: number): readonly Object3D[];
  readonly toilet: Object3D;
  /** Ground height at the facade's front door, out in the garden. */
  readonly doorstepY: number;
  /** "Come here, please." The lift's own summon — see `liftRide.ts`. Each child's own lift. */
  callLift(by?: Actor): void;
  /** The lift's floors as her chips, while she is in the car and has no panel of her own (a child who is not player one); null otherwise. */
  liftFloors(by?: Actor): readonly FloorInfo[] | null;
  /** Take her to `floor`: the floor she is on lets her out. */
  goInLift(floor: number, by?: Actor): void;
  /** Show the Climb / Descend menu for `deck`'s stairwell. */
  /** Use the loo. Re-checks that she is actually in the room. `by`: the child whose chip it was (player one where none is named), as for every action below. */
  useToilets(by?: Actor): void;
  /** "Please come with me" / "never mind" — toggles the grown-up. */
  askGrownUp(by?: Actor): void;
  /** He has said yes to the other child: one at a time. */
  grownUpIsWithAnother(by?: Actor): boolean;
  /** Open shop unit `unitId`'s purchase panel. */
  openShop(unitId: string, by?: Actor): void;

  /**
   * Every place at the banquet (`castleFurniture.ts`'s `greatHallSeats`) —
   * handed in, because the seating plan is measured off the castle kit, which
   * is the interior's lazy chunk (`castleInterior.ts`). Empty until the
   * interior is furnished, when she cannot be in the hall to sit anyway.
   */
  readonly banquetSeats: readonly GreatHallSeat[];
  /** How close a tap must land to a blank place to mean it (`SIT_PICK_RADIUS`). */
  readonly banquetSeatPickRadius: number;
  /**
   * Which blank place at the banquet she is sitting in, or `null` — the same
   * mechanism the hotel's `seatedAt` is, and for the same reason: it is what
   * turns one chip ("Sit down to eat") into the row she gets once she is
   * down (the food, and the way back up).
   */
  readonly banquetSeat: number | null;
  /** The other child is sitting in place `index`: it is hers, and is not offered. */
  banquetSeatTaken(index: number): boolean;
  /** Sit down in free place `index` of `greatHallSeats`. */
  sitAtFeast(index: number, by?: Actor): void;
  /** Have some of `kind`, wherever she is sitting. */
  eatAtFeast(kind: FeastProp, by?: Actor): void;
  /** Get up, and call the pets back off their table. */
  leaveFeast(by?: Actor): void;
}

export function buildingInteractZones(state: BuildingZoneState, by?: Actor): InteractZone[] {
  const zones: InteractZone[] = [];
  /** One immutable action list per deck, built on first use. */

  // Allocated once per call rather than once per deck: five decks share one
  // lift chip, and an action list is immutable. The stairs cannot be shared any
  // more — since issue #122 each deck's chip carries *which* stairwell it is,
  // rather than firing an unaddressed press for `Building` to work out.
  const callAction: readonly ZoneAction[] = [
    { id: PRIMARY_ACTION, label: 'Call the lift', glyph: 'lift', thing: LIFT_THING, run: (by) => state.callLift(by) },
  ];

  // The way in, out in the garden. A tap on the tower walks a child to the top
  // of the front steps, and stepping over the threshold does the rest. Not
  // while she is already in — see `BuildingZoneState.inside`.
  if (!state.inside) {
    zones.push({
      id: 'frontDoor',
      label: 'The Big Building',
      // On the door's centre line, which the doormat owns — and which the slide's
      // planner keeps its low chute off (`slide/solve.ts`'s castleDoorComplaint).
      x: facadeX(CASTLE_DOORMAT_LOCAL[0]),
      y: state.doorstepY,
      z: facadeZ(BUILDING_HALF_Z + 1.4),
      pickRadius: 3.4,
      standX: facadeX(CASTLE_DOORMAT_LOCAL[0]),
      standZ: facadeZ(BUILDING_HALF_Z - 0.7),
      // Walking in is the door's, and the door is every child's.
      everyone: true,
    });
  }

  // The lift doors, once per floor. Each floor's alcove is at the same
  // floor-local spot but in that floor's **own space**, hundreds of metres from
  // the others, so there is no longer any need for the height tolerance in
  // `pickInteractZone` to keep four other decks' worth of zones out of the way:
  // only one of these is ever within reach at all.
  const inCar = state.liftFloors(by);
  const floorChips: readonly ZoneAction[] | null = inCar
    ? [...inCar.filter((one) => !one.here), ...inCar.filter((one) => one.here)].map((one) => ({
        id: `lift-go-${one.index}`,
        label: one.here ? 'Get out here' : one.name,
        glyph: one.here ? 'lift' : (one.icon ?? 'lift'),
        run: (by) => state.goInLift(one.index, by),
      }))
    : null;
  for (const floor of CASTLE_FLOORS) {
    // The lift's one action is its call button, which is the same `call()` the
    // brushed-metal panel's own big round button fires (`ui/LiftPanel.ts`). So
    // tapping the lift from across the lobby walks her over and summons the car
    // in one gesture, and the panel — a far better affordance than any chip
    // once she is standing there — takes over from the doors onwards.
    zones.push({
      id: `lift-${floor.index}`,
      label: 'Lift',
      x: floorX(floor, LIFT_PICK_X),
      y: BUILDING_BASE_Y,
      z: floorZ(floor, LIFT_DOOR_Z),
      pickRadius: 2.8,
      standX: floorX(floor, LIFT_STAND_X),
      standZ: floorZ(floor, LIFT_DOOR_Z),
      outline: state.liftDoors(floor.index).map(highlightObject),
      // Each child's own lift: her call, and her ride.
      everyone: true,
      // **In the car, a child with no panel of her own has its buttons as
      // chips** (the panel is player one's, at the side of the whole screen):
      // the other floors first, top down, then the way out here. A lift is a
      // ride, so then its zone says it can be pressed from inside one.
      ...(floorChips ? { selectableWhileRiding: true } : {}),
      actions: () => floorChips ?? callAction,
    });

  }

  zones.push({
    id: 'trampoline',
    label: 'Bouncy trampoline',
    x: floorX(CASTLE_ROOF, TRAMPOLINE_X),
    y: state.trampolineSurfaceY,
    z: floorZ(CASTLE_ROOF, TRAMPOLINE_Z),
    pickRadius: TRAMPOLINE_RADIUS + 0.5,
    standX: floorX(CASTLE_ROOF, TRAMPOLINE_X),
    standZ: floorZ(CASTLE_ROOF, TRAMPOLINE_Z),
    // Landing on it is the interaction, so it offers no chip — and, by the
    // SELECTION RULE, is never outlined either. Whoever lands on it bounces.
    everyone: true,
  });

  const slideTop = stepsWalk(ROOF_SLIDE_STEPS).at(-1)!;
  zones.push({
    id: 'giantSlide',
    label: 'Ginormous slide',
    // On the platform at the top of its steps: standing there is boarding it.
    x: floorX(CASTLE_ROOF, slideTop.x),
    y: BUILDING_BASE_Y + slideTop.y,
    z: floorZ(CASTLE_ROOF, slideTop.z),
    pickRadius: 2.4,
    standX: floorX(CASTLE_ROOF, slideTop.x),
    standZ: floorZ(CASTLE_ROOF, slideTop.z),
    // Whoever stands on the platform rides, one at a time.
    everyone: true,
  });

  // Tapping the loo walks her *in* and then presses — `TOILET_STAND` is now a
  // spot inside `TOILET_ROOM` rather than one in the corridor outside it, so
  // the tap route and the walk-up-and-press route both end up in the room,
  // which is the only place the press is accepted (see `Building`).
  zones.push(
    pressZone(
      {
        id: 'toilets',
        label: 'Toilets',
        x: worldX(TOILET_STAND_X),
        y: deckY(TOILET_DECK),
        z: worldZ(TOILET_STAND_Z),
        pickRadius: 3.2,
        standX: worldX(TOILET_STAND_X),
        standZ: worldZ(TOILET_STAND_Z),
        outline: [highlightObject(state.toilet)],
        everyone: true,
      },
      (by) => state.useToilets(by),
      'toilet',
      'Use the toilet',
      () => TOILET_THING,
    ),
  );

  // The seven shops. Tapping a counter walks you to the serving spot and opens
  // *that* counter on arrival — the chip names the unit, so the walk and the
  // key press cannot end up at different tills (issue #122).
  //
  // The chip says what the stall *sells* ("See the toys!") rather than "Go
  // shopping!": seven stalls in a row all offering the same three words told a
  // child nothing about which one she was standing at. The words come from the
  // shop's own definition (`unit.sells`), so a new stall arrives with its own
  // prompt and there is no list here to forget to update.
  for (const unit of MALL_STALLS) {
    if (state.shopRests(unit.id)) continue;
    const [counterX, counterZ] = shopLocalToBuilding(unit, 0, COUNTER_Z * SHOP_SCALE);
    const [standX, standZ] = shopLocalToBuilding(unit, 0, SHOP_STAND_Z);
    const counter =
      pressZone(
        {
          id: `shop-${unit.id}`,
          label: unit.title,
          x: worldX(counterX),
          y: deckY(unit.deck),
          z: worldZ(counterZ),
          // Wide enough to take a tap anywhere on the kiosk — counter, shelves
          // or the awning above it — without reaching the next shop along.
          pickRadius: SHOP_PICK_RADIUS,
          standX: worldX(standX),
          standZ: worldZ(standZ),
          outline: [highlightObject(state.shopFront(unit.id))],
        },
        (by) => state.openShop(unit.id, by),
        unit.chip ? unit.glyph : 'bag',
        unit.chip ?? `See the ${unit.sells.toLowerCase()}!`,
        // The chip shows what the shop sells, as itself: the Ice Cream
        // counter's chip is our ice cream (`ui/thingIcon.ts`).
        () => (unit.showcase ? catalogueThing(unit.showcase) : null) ?? firstOnSale(unit.id),
      );
    // Every child's, each at her own counter; one at a time at the same one. A shirt is drawn in her own part of the screen, by both at once if they like.
    zones.push(unit.id === SHIRT_STALL.id ? { ...counter, everyone: true } : { ...counter, everyone: true, actions: (by) => state.shopTaken(unit.id, by) ?? counter.actions!(by) });
  }

  // **The blank places at the banquet** (#449). Jim: *"no free spaces for the
  // player to sit … the action to sit and eat on the blank spaces."*
  //
  // Shaped on the hotel breakfast room's chair zone, which has solved
  // walk-to-a-free-chair-and-sit since #276 — down to the two details that
  // are easy to leave out and expensive to leave out:
  //
  //  - **`selectableWhileRiding`.** Sitting is a ride as far as the engine
  //    cares, and a zone is not offered while riding unless it says so. Without
  //    it, sitting down eats every chip *including the way back up*, and a
  //    child is stuck at the table for ever.
  //  - **The chip says what leaving *this* is.** "Leave the feast", not "Hop
  //    down" — Jim's own correction on the breakfast room (7 Aug 2026): a child
  //    sitting at a table reads "Hop down" as another thing to do at the table
  //    rather than as the way out of it.
  //
  // Only the free places get a zone at all. A place with a child already in it
  // offers nothing, which is the same mechanism the hotel's `chair.taken` is:
  // a chip that appears and then refuses teaches a six-year-old that chips
  // sometimes lie.
  // **A child who is not player one has three keys and no way-out button of
  // her own yet** (E, F and R; the corner's Leave button is player one's), so
  // her row is two dishes and the way back up: a fourth chip would have no
  // key, and it would be the one that lets her leave the table.
  const feastFoods = by !== undefined && by.index > 0 ? FEAST_FOODS.slice(0, 2) : FEAST_FOODS;
  state.banquetSeats.forEach((seat, index) => {
    if (!seat.free || state.banquetSeatTaken(index)) return;
    zones.push({
      id: `banquet-seat-${index}`,
      label: 'A place at the feast',
      x: floorX(CASTLE_HALL, seat.x),
      // Chest height on a seated child, so the tap target is her place at the
      // table rather than the flagstones under the bench.
      y: BUILDING_BASE_Y + 1,
      z: floorZ(CASTLE_HALL, seat.z),
      pickRadius: state.banquetSeatPickRadius,
      // The seating plan's own stand spot — measured out past the bench plank
      // it belongs to, rather than a fixed distance guessed here. See
      // `castleFurniture.ts`'s `SIT_STAND_BACK`.
      standX: floorX(CASTLE_HALL, seat.standX),
      standZ: floorZ(CASTLE_HALL, seat.standZ),
      standRadius: 2.2,
      selectableWhileRiding: true,
      verb: 'Sit',
      // Whoever pressed sits, eats and gets up: each child her own place.
      everyone: true,
      actions: () =>
        state.banquetSeat === index
          ? [
              ...feastFoods.map((food) => ({
                id: `feast-${food.kind}`,
                label: food.label,
                glyph: food.glyph,
                thing: food.thing,
                run: (by?: Actor) => state.eatAtFeast(food.kind, by),
              })),
              { id: 'leave-feast', label: 'Leave the feast', run: (by?: Actor) => state.leaveFeast(by) },
            ]
          : pressAction('Sit down and eat', (by) => state.sitAtFeast(index, by), 'bowl', FEAST_FOODS[0]?.thing),
    });
  });

  zones.push({
    id: 'grownUp',
    label: 'Ask a grown-up along',
    // On the roof garden's own floor, where he stands (`Building.placeGrownUp`).
    x: floorX(CASTLE_ROOF, GROWN_UP_X),
    y: BUILDING_BASE_Y,
    z: floorZ(CASTLE_ROOF, GROWN_UP_Z),
    pickRadius: 1.7,
    // Stand in front of them rather than inside them.
    standX: floorX(CASTLE_ROOF, GROWN_UP_X),
    standZ: floorZ(CASTLE_ROOF, GROWN_UP_Z + 1.4),
    outline: [highlightObject(state.grownUp)],
    everyone: true,
    // He comes with one child at a time: the other is told he is going with her friend.
    actions: (by) =>
      state.grownUpIsWithAnother(by)
        ? takenChip('Coming with your friend', 'kid')
        : pressAction(
            'Ask them along',
            (by) => state.askGrownUp(by),
            'kid',
            // The grown-up himself, as he stands (`ui/thingIcon.ts`).
            livePicture('castle:grownUp', state.grownUp, { yaw: 0.35, pitch: 0.1 }),
          ),
  });

  return zones;
}

/** The first thing a shop sells, as a chip's picture — `null` for a shop with nothing. */
function firstOnSale(shopId: string): IconThing | null {
  const item = SHOP_ITEMS.find((candidate) => candidate.shopId === shopId);
  return item ? { kind: 'item', item } : null;
}
