/**
 * **`check:umbrella-arm` — an arm is held up only for what is drawn in its
 * hand.** The real `World` and `Player`, in rain: she stands in the park until
 * her umbrella is up, walks into every building and castle floor by its own
 * door code, and her left arm must be at rest there; out again, the umbrella
 * must open again. The same for a crowd child who goes into the mall, for the
 * rain stopping, for boarding a ride, and for a balloon put away, hidden or
 * let go.
 *
 * `--mutate` leaves everybody's umbrella as it was at the door, as before the
 * fix: must go red.
 *
 * Run: `pnpm run check:umbrella-arm`
 */
import './headless-canvas.mjs';
import { PerspectiveCamera, Vector3, type InstancedMesh, type Object3D } from 'three';

// Before anything reads the weather asked for.
Object.assign(globalThis, { location: { search: '?weather=rain', pathname: '/', hash: '', href: 'http://localhost/?weather=rain' } });

const { buildHeadlessPark, quietly } = await import('./park-harness.mts');
const { saveFlags } = await import('../src/state/flags.ts');
const { gameStore } = await import('../src/state/store.ts');
const { groundNear } = await import('../src/world/building/ground.ts');
const { InputSystem } = await import('../src/core/input/InputSystem.ts');
const { Player } = await import('../src/entities/Player.ts');
const { HeldBalloons } = await import('../src/entities/HeldBalloon.ts');
const { KID_HAND_DROP } = await import('../src/art/models/kid.ts');
const { CASTLE_FLOORS, CASTLE_MALL } = await import('../src/world/building/floors.ts');
const { SHOP_ITEMS } = await import('../src/world/building/shops/catalogue.ts');
const { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } = await import('../src/world/entrance/layout.ts');
const { isOutdoors } = await import('../src/world/up.ts');
const { spaceAt } = await import('../src/world/spaces.ts');

const mutate = process.argv.includes('--mutate');
const DT = 1 / 60;
/** Long enough for an umbrella to go up or down and an arm to settle. */
const SETTLE = 90;

let failures = 0;
const say = (ok: boolean, text: string): void => {
  if (!ok) failures += 1;
  console[ok ? 'log' : 'error'](`${ok ? '  ok  ' : '  FAIL'} ${text}`);
};

saveFlags.markArrived();
const { world, scene, camera } = quietly(() => buildHeadlessPark());
const input = new InputSystem();
const player = quietly(() => new Player(world.physics, camera, new Vector3(ENTRANCE_PLAYER_X, 0, ENTRANCE_PLAYER_Z)));
scene.add(player.group);
quietly(() => world.attachPlayer(player));
const held = quietly(() => new HeldBalloons(player, world.physics));
scene.add(held.group);
const show = world.weatherShow as unknown as { umbrellas: { hers: InstancedMesh }; passUnseen(): void };
if (mutate) show.passUnseen = () => {};

const eye = new PerspectiveCamera(20, 2, 0.1, 400);
let frame = 0;
function run(frames: number): void {
  for (let i = 0; i < frames; i += 1, frame += 1) {
    const context = { dt: DT, elapsed: frame * DT, input, playerPosition: player.position, cameraForward: camera.forward, frame };
    camera.snapTo(player.position);
    quietly(() => {
      player.update(context);
      world.update(context);
      world.physics.step(DT, 1);
      held.update(context, eye);
    });
  }
}
const standInPark = (): void => {
  player.teleportTo(ENTRANCE_PLAYER_X, groundNear(world.physics, ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z, 3), ENTRANCE_PLAYER_Z, 0);
};

/** Standing, an empty hand hangs within this of straight down, radians, on an arm of its own length. */
const AT_REST = 0.3;
const describe = (arm: Object3D): string => `turned ${arm.rotation.x.toFixed(2)}, ${arm.rotation.z.toFixed(2)}, hand at ${arm.children[1]!.position.y.toFixed(2)}`;
const atRest = (arm: Object3D): boolean =>
  Math.abs(arm.rotation.x) < AT_REST && Math.abs(arm.rotation.z) < AT_REST && Math.abs(arm.children[1]!.position.y + KID_HAND_DROP) < 1e-6;
const herUmbrella = (): boolean => world.parkDrawn && show.umbrellas.hers.count > 0;
const empty = (where: string): void => {
  const { leftArm } = player.model;
  say(!herUmbrella() && atRest(leftArm), `${where}: no umbrella drawn, her left arm ${describe(leftArm)}`);
};
const holding = (where: string): void => {
  const { leftArm } = player.model;
  say(herUmbrella() && leftArm.rotation.z < -1, `${where}: her umbrella ${herUmbrella() ? 'up' : 'NOT up'}, her left arm ${describe(leftArm)}`);
};

standInPark();
run(SETTLE);
holding('in the park, in rain');

const inside = world as unknown as {
  building: { spaces: { changeTo(midpoint: () => void): void }; leaveInterior(): void };
  hotel: { interior: { leaveToPark(): void } | null };
  library: { standOutside(facing: number): void };
  arcade: { standOutside(facing: number): void };
  planetarium: { standOutside(facing: number): void };
  penguinHouse: { standOutside(facing: number): void };
  reptileHouse: { leaveToOutside(): void };
};
const leaveCastle = (): void => inside.building.spaces.changeTo(() => inside.building.leaveInterior());
const leaveHotel = (): void => inside.hotel.interior?.leaveToPark();
const { hotel, library, arcade, penguinHouse, planetarium, reptileHouse } = world;
const doors: { name: string; enter: () => boolean; leave: () => void }[] = [
  ...CASTLE_FLOORS.map(({ index, space }) => ({ name: space, enter: () => world.building.enterCastleSpawn(index), leave: leaveCastle })),
  { name: 'hotel lobby', enter: () => hotel.requestEnterLobby(), leave: leaveHotel },
  { name: 'hotel suite', enter: () => hotel.requestEnterSuite(), leave: leaveHotel },
  { name: 'library', enter: () => library.requestEnter(), leave: () => inside.library.standOutside(0) },
  { name: 'arcade', enter: () => arcade.requestEnter(), leave: () => inside.arcade.standOutside(0) },
  { name: 'reptile house', enter: () => reptileHouse.requestEnter(), leave: () => inside.reptileHouse.leaveToOutside() },
  { name: 'planetarium', enter: () => planetarium.requestEnter(), leave: () => inside.planetarium.standOutside(0) },
  { name: 'penguin house', enter: () => penguinHouse.requestEnter(), leave: () => inside.penguinHouse.standOutside(0) },
];
for (const { name, enter, leave } of doors) {
  const before = player.umbrella;
  say(quietly(enter), `${name}: its door lets her in`);
  run(SETTLE);
  say(before === 1 && !isOutdoors(player.position.x, player.position.z), `${name}: she went in to ${spaceAt(player.position.x, player.position.z)} with her umbrella up`);
  empty(name);
  quietly(leave);
  run(1);
  standInPark();
  run(SETTLE);
  holding(`${name}, out again into rain`);
}

// The other children: one with hers up goes in at the mall's door while she shops.
{
  say(quietly(() => world.building.enterCastleSpawn(CASTLE_MALL.index)), 'she goes into the mall');
  run(1);
  const child = world.npcs.children.find((one) => one.umbrella === 1 && one.onOwnFeet && !one.avatar.wheelchair && isOutdoors(one.position.x, one.position.z));
  if (!child) say(false, 'no child in the park has an umbrella up: nothing was asked of the crowd');
  else {
    const { x, y, z } = player.position;
    child.stepThroughDoor(x + 1.5, y, z, 0);
    run(SETTLE);
    const arm = child.avatar.rig.leftArm;
    const indoors = !isOutdoors(child.position.x, child.position.z);
    // She walks about in there, so only what an umbrella does to an arm is asked.
    say(indoors && child.umbrella === 0 && arm.rotation.z > 0 && Math.abs(arm.children[1]!.position.y + KID_HAND_DROP) < 1e-6, `a child in the mall: umbrella ${child.umbrella}, her left arm ${describe(arm)}`);
  }
  quietly(leaveCastle);
  run(1);
  standInPark();
  run(SETTLE);
}

// A ride, and the rain stopping. 'walking' has no pose of its own to hide an arm left up.
holding('before a ride');
player.beginRide({ release: () => {} } as never);
player.ridePosture = 'walking';
run(2);
empty('on a ride');
player.endRide({ x: player.position.x, y: player.position.y, z: player.position.z });
standInPark();
run(SETTLE);
holding('off the ride');
const sky = world.weather as unknown as { held: string };
sky.held = 'clear';
run(60 * 10);
empty('the rain has stopped');

// Balloons: in her right hand, indoors and out, for as long as they are drawn.
{
  const right = (): Object3D => player.model.rightArm;
  const balloon = SHOP_ITEMS.find((item) => item.kind === 'balloon')!;
  const give = async (): Promise<void> => {
    quietly(() => gameStore.buy({ ...balloon, price: 0 } as never));
    await Promise.resolve();
    run(SETTLE);
  };
  const out = async (following: boolean): Promise<void> => {
    quietly(() => {
      for (const item of gameStore.get().inventory) if (item.kind === 'balloon') gameStore.setFollowing(item.uid, following);
    });
    await Promise.resolve();
    run(SETTLE);
  };
  await give();
  await out(true);
  quietly(() => world.building.enterCastleSpawn(CASTLE_MALL.index));
  run(SETTLE);
  say(held.bodies.length === 1 && right().rotation.z > 0.9, `in the mall with a balloon: ${held.bodies.length} out, her right arm ${describe(right())}`);
  held.group.visible = false;
  run(SETTLE);
  say(atRest(right()), `its balloon not drawn: her right arm ${describe(right())}`);
  held.group.visible = true;
  run(SETTLE);
  say(right().rotation.z > 0.9, `drawn again: her right arm ${describe(right())}`);
  await out(false);
  say(held.bodies.length === 0 && atRest(right()) && atRest(player.model.leftArm), `put away: ${held.bodies.length} out, her right arm ${describe(right())}`);
}

if (failures > 0) {
  console.error(`\n✗ check:umbrella-arm: ${failures} failed${mutate ? ' (--mutate: expected)' : ''}`);
  process.exit(1);
}
console.log('\n✓ check:umbrella-arm');
process.exit(0);
