import { beforeAll, describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/core/types';
import type { Player } from '../../src/entities/Player';
import type { CharacterStore } from '../../src/state/store';
import type { CastleFloor } from '../../src/world/building/floors';
import type { InteractZone } from '../../src/world/interact';
import type { Actor, ActorParts } from '../../src/world/players';
import type { SpaceTransitionControls } from '../../src/world/SpaceManager';
import type { World } from '../../src/world/World';

/**
 * **Inside the castle, for either child** (`Building.ts`, `interactZones.ts`):
 * the lift, the trampoline, the toilets, the grown-up, the banquet and the
 * ginormous slide are done for whoever pressed or walked up, and player one
 * is the control in every case: nothing of hers moves.
 *
 * The real park, headless, with two real `Player`s, in the shape of
 * `actionsForEach.test.ts` and `twoInTheCastle.test.ts`. A child is put on a
 * floor by being stood on it (the castle adopts her there), her chips are
 * asked as her own `Selection` asks them (`world.interactZones(second)`,
 * `zonesFor`), and run for her.
 *
 * **Seen red** (1 Jan 2027, park 5), each clause by breaking what it is for:
 * - every `lifts[i]` made player one's (`liftFor(() => this.occupancy.first)`):
 *   "her call brings her own lift: she is in the car: expected false to be true";
 * - `handleTrampoline` keeping one `wasOnPad` for both: "player two bounces
 *   too: expected false to be true";
 * - `useToilets` ignoring `by`: "the loo is used: expected null not to be null";
 * - `askGrownUp` toggling for anybody: "he is still coming with player two";
 * - the grown-up and his zone at the old stacked roof's place (`worldX`,
 *   `deckY(TOP_DECK)`, in `interiorRoot`): "his chip is on the roof garden:
 *   expected 'The mall' to be 'The roof garden'";
 * - `sitAtFeast` without `seatTakenByAnother`: "player one cannot take her
 *   place: expected true to be false";
 * - `checkRideTriggers` without `slideFor`: "player one waits on the platform";
 * - `WildPets.ask` always into the page's store: "it is hers: expected +0 to be 1";
 * - `onEmptied` ignoring who kicked: "hers: expected false to be true".
 */

/** What this asks of the castle that is private to it. */
interface CastleInside {
  readonly ride: { readonly rider: { readonly player: Player } } | null;
  readonly toilets: { readonly routine: { readonly timer: number | null } };
  readonly grownUpWith: { readonly player: Player } | null;
  readonly trampoline: { readonly surfaceY: number };
  readonly banquetSeats: readonly (number | null)[];
  readonly wasOnPad: boolean[];
  readonly wasAirborne: boolean[];
}

let world: World;
let one: Player;
let two: Player;
let first: Actor;
let second: Actor;
let hers: CharacterStore;
let mine: CharacterStore;

const petsOf = (store: CharacterStore): number => store.get().inventory.filter((item) => item.kind === 'pet').length;
let ballPitSecret: string;
const hasTheSecret = (store: CharacterStore): boolean => store.get().collection[ballPitSecret]?.discovered === true;
let inside: CastleInside;
let floors: typeof import('../../src/world/building/floors');
let layout: typeof import('../../src/world/building/layout');
let zonesFor: typeof import('../../src/world/interact').zonesFor;
let roofPlatform: { x: number; y: number; z: number };
let entrance: import('../../src/world/tapSpacing').PortalBand;
let elapsed = 0;

function frame(dt = 1 / 60): void {
  elapsed += dt;
  world.building.update({
    dt,
    elapsed,
    frame: Math.round(elapsed * 60),
    playerPosition: one.position,
    input: { manualMoveActive: false, moveAmount: 0, justPressed: () => false, peekX: 0, peekY: 0 },
  } as unknown as FrameContext);
}

function frames(count: number): void {
  for (let i = 0; i < count; i += 1) frame();
}

/** Frames until `done`, and whether it was. */
function until(done: () => boolean, most = 600): boolean {
  for (let i = 0; i < most && !done(); i += 1) frame();
  return done();
}

function standAt(player: Player, x: number, y: number, z: number): void {
  if (player.riding) player.rideHolder?.letGo();
  if (player.riding) player.endRide({ x, y, z });
  player.position.set(x, y, z);
  player.previousPosition.copy(player.position);
}

/** On `floor` at its own (x, z), and a frame for the castle to find her there. */
function onFloor(player: Player, floor: CastleFloor, x: number, z: number): void {
  standAt(player, floors.floorX(floor, x), layout.BUILDING_BASE_Y, floors.floorZ(floor, z));
  frames(2);
}

/**
 * Player one onto `floor` the way she gets there: in at the front door, and
 * up in her own lift, by its panel. (Only a child who is not player one is
 * taken for inside when found standing on a floor.)
 */
function oneTo(floor: CastleFloor, x = layout.LIFT_STAND_X, z = layout.LIFT_DOOR_Z): void {
  standAt(one, entrance.centreX, entrance.y, entrance.centreZ);
  frame();
  expect(world.building.playerIsInside, 'control: player one is in at the front door').toBe(true);
  frames(70);
  if (floor.index !== floors.CASTLE_MALL.index) {
    onFloor(one, floors.CASTLE_MALL, layout.LIFT_STAND_X, layout.LIFT_DOOR_Z);
    const panel = world.building.liftPanel;
    panel.call();
    expect(until(() => one.riding), 'control: her lift came').toBe(true);
    panel.go(floor.index);
    expect(until(() => !one.riding), 'control: and let her out').toBe(true);
    frames(70);
  }
  onFloor(one, floor, x, z);
  expect(floorOf(one), 'control: player one is on the floor asked for').toBe(floor.name);
}

function floorOf(player: Player): string | null {
  return floors.castleFloorAt(player.position.x, player.position.z)?.name ?? null;
}

/** The castle's zones as `actor`'s own selection is offered them. */
function offered(actor: Actor): readonly InteractZone[] {
  return zonesFor(world.interactZones(actor), actor, []);
}

function zoneFor(actor: Actor, id: string): InteractZone | undefined {
  return offered(actor).find((zone) => zone.id === id);
}

/** Both children out of the castle, on their feet, every door's cooldown run out. */
function reset(): void {
  if (one.riding) one.rideHolder?.letGo();
  if (two.riding) two.rideHolder?.letGo();
  world.building.releasePlayer();
  world.releaseVisitor(two);
  standAt(one, 0, 0, 0);
  standAt(two, 1, 0, 0);
  frames(70);
  expect(world.building.playerIsInside, 'control: player one is out').toBe(false);
  expect(world.building.isInside(two), 'control: player two is out').toBe(false);
  expect(one.riding || two.riding, 'control: both on their own feet').toBe(false);
}

beforeAll(async () => {
  const BUILT_PARKS = '../../scripts/lib/builtParks.mts';
  const { builtParkFileOf } = (await import(/* @vite-ignore */ BUILT_PARKS)) as {
    builtParkFileOf: (root: string, seed: number, env: Readonly<Record<string, string | undefined>>) => unknown;
  };
  (globalThis as { __LGP_RESOLVE_PARK_FILE__?: (seed: number) => unknown }).__LGP_RESOLVE_PARK_FILE__ = (asked) =>
    builtParkFileOf(new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), asked, process.env);
  const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';
  await import(/* @vite-ignore */ HEADLESS_CANVAS);
  await import('../../procgen/install.ts');
  const HARNESS = '../../scripts/park-harness.mts';
  const { buildHeadlessPark } = (await import(/* @vite-ignore */ HARNESS)) as { buildHeadlessPark: () => { world: World } };
  const { Vector3 } = await import('three');
  const { IsoCamera } = await import('../../src/core/IsoCamera');
  const { Player: PlayerClass } = await import('../../src/entities/Player');
  const { guestProfile } = await import('../../src/state/profile');
  const steps = await import('../../src/world/slide/steps');
  zonesFor = (await import('../../src/world/interact')).zonesFor;
  floors = await import('../../src/world/building/floors');
  layout = await import('../../src/world/building/layout');

  world = buildHeadlessPark().world;
  inside = world.building as unknown as CastleInside;
  entrance = (await import('../../src/world/building/Building')).castleEntranceBand();
  one = new PlayerClass(world.physics, new IsoCamera(), new Vector3(0, 0, 0));
  hers = guestProfile(2).store;
  mine = (await import('../../src/state/store')).gameStore;
  ballPitSecret = (await import('../../src/state')).BALL_PIT_SECRET;
  two = new PlayerClass(world.physics, new IsoCamera(), new Vector3(1, 0, 0), hers);
  world.attachPlayer(one);
  // Not aboard the cat bus: what is asked here is the castle, of children on their own feet.
  const { arrival } = world.entrance;
  if (arrival) arrival.attachSecond = () => {};
  const doors: SpaceTransitionControls = { cancelWalk: () => {}, snapCamera: () => {}, iris: (midpoint) => midpoint() };
  world.attachVisitor(two, doors);
  first = world.players.first;
  second = world.players.of(two)!;
  world.players.seat(second, { store: hers, walkTo: () => false } as unknown as ActorParts);
  const top = steps.stepsWalk(steps.ROOF_SLIDE_STEPS).at(-1)!;
  roofPlatform = { x: floors.floorX(floors.CASTLE_ROOF, top.x), y: layout.BUILDING_BASE_Y + top.y, z: floors.floorZ(floors.CASTLE_ROOF, top.z) };
  expect(world.building.furnished, 'control: the castle is furnished').toBe(true);
  if (one.riding) one.endRide({ x: 0, y: 0, z: 0 });
  if (two.riding) two.endRide({ x: 1, y: 0, z: 0 });
}, 240_000);

describe('the castle lift, for each child', () => {
  it('a second child calls it, is drawn in, is offered the floors as chips, and is taken to the one she presses', () => {
    reset();
    onFloor(two, floors.CASTLE_MALL, layout.LIFT_STAND_X, layout.LIFT_DOOR_Z);
    expect(world.building.isInside(two), 'control: the castle has her on the mall').toBe(true);
    const oneAt = one.position.clone();
    const lift = zoneFor(second, `lift-${floors.CASTLE_MALL.index}`);
    expect(lift, 'the lift is offered to her').toBeDefined();
    const call = lift!.actions!(second);
    expect(call.map((action) => action.label)).toEqual(['Call the lift']);
    call[0]!.run(second);
    expect(until(() => two.riding), 'her call brings her own lift: she is in the car').toBe(true);
    expect(one.riding, 'player one is not in it').toBe(false);
    expect(world.building.liftPanel.panelState(), "player one's panel shows nothing: it is not her lift").toBeNull();
    // In the car her chips are the floors: the two others, top first, then the way out here.
    const chips = zoneFor(second, `lift-${floors.CASTLE_MALL.index}`)!;
    expect(chips.selectableWhileRiding, 'pressable from inside the car').toBe(true);
    const labels = chips.actions!(second).map((action) => action.label);
    expect(labels).toEqual([floors.CASTLE_ROOF.name, floors.CASTLE_HALL.name, 'Get out here']);
    // Player one's own list has no floor chips: hers are the panel's.
    expect(world.interactZones(first).find((zone) => zone.id === chips.id)!.actions!(first).map((action) => action.label)).toEqual(['Call the lift']);
    chips.actions!(second)[0]!.run(second);
    expect(until(() => !two.riding), 'she is let out').toBe(true);
    expect(floorOf(two), 'on the roof garden').toBe(floors.CASTLE_ROOF.name);
    expect(one.position.distanceTo(oneAt), 'player one has not moved').toBe(0);
    // And down again to the mall, the floor with the door: nobody is left upstairs.
    frames(70);
    onFloor(two, floors.CASTLE_ROOF, layout.LIFT_STAND_X, layout.LIFT_DOOR_Z);
    zoneFor(second, `lift-${floors.CASTLE_ROOF.index}`)!.actions!(second)[0]!.run(second);
    expect(until(() => two.riding), 'the lift comes for her on the roof').toBe(true);
    const down = zoneFor(second, `lift-${floors.CASTLE_ROOF.index}`)!.actions!(second);
    down.find((action) => action.label === floors.CASTLE_MALL.name)!.run(second);
    expect(until(() => !two.riding)).toBe(true);
    expect(floorOf(two), 'back on the mall').toBe(floors.CASTLE_MALL.name);
  });

  it("player one's is the panel's, as ever, while player two rides her own", () => {
    reset();
    oneTo(floors.CASTLE_MALL);
    onFloor(two, floors.CASTLE_MALL, layout.LIFT_STAND_X, layout.LIFT_DOOR_Z + 0.8);
    const panel = world.building.liftPanel;
    expect(panel.panelState()?.mode, 'control: her panel offers the call').toBe('call');
    panel.call();
    zoneFor(second, `lift-${floors.CASTLE_MALL.index}`)!.actions!(second)[0]!.run(second);
    expect(until(() => one.riding && two.riding), 'both are in the car').toBe(true);
    expect(panel.panelState()?.mode).toBe('floors');
    panel.go(floors.CASTLE_HALL.index);
    expect(until(() => !one.riding), 'player one is let out').toBe(true);
    expect(floorOf(one), 'in the great hall').toBe(floors.CASTLE_HALL.name);
    expect(two.riding, 'player two is still in the car').toBe(true);
    expect(floorOf(two), 'on the mall').toBe(floors.CASTLE_MALL.name);
    const out = zoneFor(second, `lift-${floors.CASTLE_MALL.index}`)!.actions!(second);
    out.find((action) => action.label === 'Get out here')!.run(second);
    expect(until(() => !two.riding), 'and gets out where she is').toBe(true);
    expect(floorOf(two)).toBe(floors.CASTLE_MALL.name);
  });
});

describe('the roof garden, for each child', () => {
  it('the trampoline bounces whoever lands on it', () => {
    reset();
    const x = floors.floorX(floors.CASTLE_ROOF, layout.TRAMPOLINE_X);
    const z = floors.floorZ(floors.CASTLE_ROOF, layout.TRAMPOLINE_Z);
    oneTo(floors.CASTLE_ROOF);
    onFloor(two, floors.CASTLE_ROOF, layout.LIFT_STAND_X, layout.LIFT_DOOR_Z + 0.8);
    frames(70);
    standAt(one, x, inside.trampoline.surfaceY, z);
    frame();
    expect(one.isAirborne, 'control: player one bounces').toBe(true);
    // Player one is stood still on the pad, as the castle remembers her: one
    // shared "was on it" would now keep player two down.
    standAt(one, x, inside.trampoline.surfaceY, z);
    (one as unknown as { airborne: boolean }).airborne = false;
    inside.wasOnPad[0] = true;
    inside.wasAirborne[0] = false;
    standAt(two, x + 0.3, inside.trampoline.surfaceY, z);
    frame();
    expect(one.isAirborne, 'control: player one, at rest on it, is not thrown again').toBe(false);
    expect(two.isAirborne, 'player two bounces too').toBe(true);
  });

  it('the grown-up stands on the roof garden, where a child can walk up to him', () => {
    reset();
    const zone = world.interactZones(first).find((candidate) => candidate.id === 'grownUp')!;
    expect(floors.castleFloorAt(zone.x, zone.z)?.name, 'his chip is on the roof garden').toBe(floors.CASTLE_ROOF.name);
    expect(floors.castleFloorAt(zone.standX, zone.standZ)?.name, 'and so is where she stands to ask').toBe(floors.CASTLE_ROOF.name);
    expect(zone.y, "at its floor's height").toBeCloseTo(layout.BUILDING_BASE_Y, 3);
    const him = (world.building as unknown as { grownUp: { root: import('three').Object3D } }).grownUp.root;
    him.updateWorldMatrix(true, false);
    const at = him.matrixWorld.elements;
    expect(Math.hypot(at[12]! - zone.x, at[14]! - zone.z), 'he is drawn where his chip is, metres').toBeLessThan(0.01); // flat-ok: one spot on a level floor
    expect(at[13]!, 'with his feet on its paving').toBeCloseTo(layout.BUILDING_BASE_Y, 3);
    // The control: the trampoline, which is on the roof garden, by the same asking.
    const pad = world.interactZones(first).find((candidate) => candidate.id === 'trampoline')!;
    expect(floors.castleFloorAt(pad.x, pad.z)?.name).toBe(floors.CASTLE_ROOF.name);
  });

  it('the grown-up comes with one child at a time, and the other is told', () => {
    reset();
    oneTo(floors.CASTLE_ROOF, layout.GROWN_UP_X, layout.GROWN_UP_Z + 1.4);
    onFloor(two, floors.CASTLE_ROOF, layout.GROWN_UP_X + 0.8, layout.GROWN_UP_Z + 1.4);
    const ask = zoneFor(second, 'grownUp')!.actions!(second);
    expect(ask[0]!.taken, 'control: free to ask').toBeUndefined();
    ask[0]!.run(second);
    expect(inside.grownUpWith?.player === two, 'he is coming with player two').toBe(true);
    const told = world.interactZones(first).find((zone) => zone.id === 'grownUp')!.actions!(first);
    expect(told[0]!.taken, 'player one is told, with a chip that does nothing').toBe(true);
    told[0]!.run(first);
    world.building.askGrownUp(first);
    expect(inside.grownUpWith?.player === two, 'he is still coming with player two').toBe(true);
    zoneFor(second, 'grownUp')!.actions!(second)[0]!.run(second);
    expect(inside.grownUpWith === null, 'never mind: he is free again').toBe(true);
    world.building.askGrownUp();
    expect(inside.grownUpWith?.player === one, 'asked bare, as a check asks, it is player one').toBe(true);
    world.building.askGrownUp();
  });

  it('the ginormous slide takes one child at a time: the other waits on the platform and goes when it is free', () => {
    reset();
    oneTo(floors.CASTLE_ROOF);
    onFloor(two, floors.CASTLE_ROOF, layout.LIFT_STAND_X, layout.LIFT_DOOR_Z + 0.8);
    frames(70);
    standAt(two, roofPlatform.x, roofPlatform.y, roofPlatform.z);
    frame();
    expect(inside.ride !== null && inside.ride.rider.player === two, 'player two rides').toBe(true);
    expect(two.riding).toBe(true);
    expect(world.building.isInside(two), 'she has left the castle by it').toBe(false);
    expect(world.building.playerIsInside, 'player one is still on the roof').toBe(true);
    standAt(one, roofPlatform.x, roofPlatform.y, roofPlatform.z);
    frames(3);
    expect(one.riding, 'player one waits on the platform').toBe(false);
    expect(inside.ride !== null && inside.ride.rider.player === two, 'it is still player two riding').toBe(true);
    // Player two is let off at the bottom, as every ride lets a child go.
    two.rideHolder!.letGo();
    expect(two.riding, 'player two is off').toBe(false);
    expect(inside.ride === null, 'the slide is free').toBe(true);
    standAt(one, roofPlatform.x, roofPlatform.y, roofPlatform.z);
    frames(2);
    expect(inside.ride !== null && inside.ride.rider.player === one, 'and player one goes').toBe(true);
    one.rideHolder!.letGo();
  });
});

describe('the roof garden\'s animals, for each child', () => {
  it('one asked by a second child joins her, into her own things, and is offered to her by her own distance', () => {
    reset();
    oneTo(floors.CASTLE_ROOF);
    // Player two across the roof from player one, an animal brought out beside her.
    onFloor(two, floors.CASTLE_ROOF, layout.GROWN_UP_X, layout.GROWN_UP_Z + 1.4);
    const pets = world.building.wildPets;
    const at = pets.bringOut('bunny', two.position.x, two.position.z);
    expect(at, 'control: a bunny is out').not.toBeNull();
    standAt(two, at!.x + 0.9, layout.BUILDING_BASE_Y, at!.z);
    expect(Math.hypot(one.position.x - at!.x, one.position.z - at!.z), 'control: player one is not near it').toBeGreaterThan(6);
    frame();
    const id = world.building.wildPets.interactZones(second).find((zone) => Math.hypot(zone.x - at!.x, zone.z - at!.z) < 0.5)!.id;
    const forHer = zoneFor(second, id)!;
    const forOne = world.interactZones(first).find((zone) => zone.id === id)!;
    // A zone's reach is how near she must be: wide while it is offered to her, narrow while it is not.
    expect(forHer.standRadius!, 'it is offered to player two, who is beside it').toBeGreaterThan(forOne.standRadius!);
    const before = { hers: petsOf(hers), mine: petsOf(mine) };
    forHer.actions!(second)[0]!.run(second);
    expect(petsOf(hers), 'it is hers').toBe(before.hers + 1);
    expect(petsOf(mine), "and not player one's").toBe(before.mine);
    expect(world.building.wildPets.interactZones(first).some((zone) => zone.id === id), 'and gone from the roof for both').toBe(false);
  });
});

describe('the ball pit, for each child', () => {
  it('the secret of emptying it goes to whoever kicked', () => {
    const emptied = world.building.ballPit.onEmptied!;
    expect(hasTheSecret(hers) || hasTheSecret(mine), 'control: neither has it yet').toBe(false);
    emptied(second);
    expect(hasTheSecret(hers), 'hers').toBe(true);
    expect(hasTheSecret(mine), "not player one's").toBe(false);
    emptied(null);
    expect(hasTheSecret(mine), 'nobody named, as the checks call it: player one').toBe(true);
  });
});

describe('the mall and the great hall, for each child', () => {
  it('the toilet is used by whoever pressed, standing in the room', () => {
    reset();
    const zone = world.interactZones(first).find((one) => one.id === 'toilets')!;
    const floor = floors.CASTLE_FLOORS[layout.TOILET_DECK]!;
    onFloor(two, floor, layout.TOILET_STAND_X, layout.TOILET_STAND_Z);
    expect(Math.hypot(two.position.x - zone.standX, two.position.z - zone.standZ), 'control: she is at its stand').toBeLessThan(0.01);
    expect(inside.toilets.routine.timer, 'control: nobody is using it').toBeNull();
    // Player one, out in the park, presses nothing into being.
    world.building.useToilets(first);
    expect(inside.toilets.routine.timer, 'control: player one is not in the room').toBeNull();
    zoneFor(second, 'toilets')!.actions!(second)[0]!.run(second);
    expect(inside.toilets.routine.timer, 'the loo is used').not.toBeNull();
  });

  it('each child sits in her own place at the banquet, eats and gets up, and a taken place is not offered', () => {
    reset();
    oneTo(floors.CASTLE_HALL);
    onFloor(two, floors.CASTLE_HALL, layout.LIFT_STAND_X, layout.LIFT_DOOR_Z + 0.8);
    const places = offered(second).filter((zone) => zone.id.startsWith('banquet-seat-'));
    expect(places.length, 'control: the banquet has blank places').toBeGreaterThan(1);
    const herPlace = places[0]!;
    const index = Number(herPlace.id.slice('banquet-seat-'.length));
    herPlace.actions!(second)[0]!.run(second);
    expect(two.riding, 'player two is sitting').toBe(true);
    expect(two.ridePosture).toBe('dining');
    expect(one.riding, 'player one is not').toBe(false);
    expect(inside.banquetSeats[1], 'in the place she pressed').toBe(index);
    // Her place is gone from player one's list, and cannot be taken by asking.
    expect(world.interactZones(first).some((zone) => zone.id === herPlace.id), 'her place is not offered to player one').toBe(false);
    herPlace.actions!(first)[0]!.run(first);
    expect(one.riding, 'player one cannot take her place').toBe(false);
    // Player one sits somewhere else, and each has her own row of food.
    const another = world.interactZones(first).find((zone) => zone.id.startsWith('banquet-seat-'))!;
    another.actions!(first)[0]!.run(first);
    expect(one.riding, 'player one sits in another').toBe(true);
    const row = zoneFor(second, herPlace.id)!.actions!(second);
    // The whole menu on her three keys, and the last chip is the way back up, by her hop button: she can always leave by a key.
    expect(row.map((action) => action.id)).toEqual(['feast-roast', 'feast-pie', 'feast-loaf', 'leave-feast']);
    expect(row.map((action) => action.hop === true)).toEqual([false, false, false, true]);
    const hersNow = world.interactZones(first).find((zone) => zone.id === another.id)!;
    expect(hersNow.actions!(first).map((action) => action.id), "player one's row is the whole menu").toEqual(['feast-roast', 'feast-pie', 'feast-loaf', 'leave-feast']);
    row[0]!.run(second);
    expect(two.eating.active, 'player two is eating').toBe(true);
    expect(one.eating.active, 'player one is not').toBe(false);
    // Both children's pets at the one pets' table: no two sent to one bowl.
    const sent: { x: number; z: number }[][] = [[], []];
    const line = (index: number) => ({ sendPetsToTable: (places: readonly { x: number; z: number }[]) => ((sent[index] = [...places]), places.length), callPetsBackFromTable: () => undefined });
    const was = world.building.petParade;
    world.building.petParade = line(0) as never;
    let hop = false;
    const controls = { justPressed: (action: string) => action === 'jump' && hop };
    world.players.seat(second, { store: hers, walkTo: () => false, parade: line(1), controls } as unknown as ActorParts);
    frame();
    expect(sent[0]!.length > 0 && sent[1]!.length > 0, "each child's pets have places").toBe(true);
    // Seen red with the places only turned round for the second child: "expected true to be false".
    expect(sent[0]!.some((place) => sent[1]!.includes(place)), 'and never the same one').toBe(false);
    // Seen red without her hop button heard: "expected true to be false".
    hop = true;
    frame();
    hop = false;
    expect(two.riding, 'player two is up, by her hop button').toBe(false);
    frame();
    expect(sent[0]!.length, "the whole table is player one's pets' again").toBeGreaterThan(sent[1]!.length);
    world.building.petParade = was;
    world.players.seat(second, { store: hers, walkTo: () => false } as unknown as ActorParts);
    expect(one.riding, 'player one is still at the table').toBe(true);
    expect(world.interactZones(first).some((zone) => zone.id === herPlace.id), 'and her place is free again').toBe(true);
    one.rideHolder!.letGo();
    expect(one.riding).toBe(false);
  });
});
