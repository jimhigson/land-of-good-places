/**
 * **Her and her pets, for real, in the headless park** — the rig that
 * `check:pet-personality` and `measure:pets-give-way` both drive: the real
 * park (`park-harness.mts`), the real `Player` on her own body, the real
 * `Parade` with her own pets, the real `NavGrid` and `TapNavigator`, stepped
 * in `Game.tick`'s order with the physics world last. The crowd's children and
 * their pets are out of the world, so whoever holds her up is one of hers.
 *
 * Wired as `Game` wires it, where the build has the wiring: the same file runs
 * against an older `main` for a control, and {@link wired} says what was there.
 */
import './headless-canvas.mjs';

/** A repeatable stand-in for `Math.random`: the same run every run. */
function seededStream(start: number): () => number {
  let state = start >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Deterministic: the park build spends Math.random on every UUID.
Math.random = seededStream(0x51ed);

const { Vector3 } = await import('three');
const { buildHeadlessPark, quietly } = await import('./park-harness.mts');
const { Player } = await import('../src/entities/Player.ts');
const { TapNavigator } = await import('../src/entities/TapNavigator.ts');
const { FrameStrides } = await import('../src/entities/frameStrides.ts');
const { playerNavGrid } = await import('../src/world/playerLattice.ts');
const { PLAYER_RADIUS } = await import('../src/core/constants.ts');
const { KID_HEIGHT } = await import('../src/art/models/kidHeight.ts');
const { gameStore } = await import('../src/state/index.ts');
const { SAVE_VERSION } = await import('../src/state/save.ts');
const { shopItem } = await import('../src/world/building/shops/catalogue.ts');
const { Parade } = await import('../src/entities/parade/Parade.ts');
const { PARADE_MEMBER_RADIUS } = await import('../src/core/constants.ts');
const { DEFAULT_RULES } = await import('../src/physics/CharacterBody.ts');
const { terrainHeight } = await import('../src/world/terrain.ts');


const park = quietly(() => buildHeadlessPark());
const world = park.world;
const physics = world.physics;
const camera = park.camera;
const player = quietly(() => new Player(physics, camera, new Vector3(0, 0, 0)));
park.scene.add(player.group);
quietly(() => world.attachPlayer(player));
if (player.riding) quietly(() => player.endRide({ x: 0, y: terrainHeight(0, 0), z: 0 } as never));
if (player.riding) throw new Error('pet-rig: she is still riding after endRide — nothing below could move her');
const navGrid = quietly(() => playerNavGrid(world));

/** The input surface `Player` and `TapNavigator` use: a thumb on the stick, or the navigator's own move. */
const input = {
  thumbX: 0,
  thumbY: 0,
  navX: 0,
  navY: 0,
  manualMoveActive: false,
  sprint: false,
  jumpAsked: false,
  jumpNow: false,
  get moveX(): number {
    return this.manualMoveActive ? this.thumbX : this.navX;
  },
  get moveY(): number {
    return this.manualMoveActive ? this.thumbY : this.navY;
  },
  pressVirtual(action: string): void {
    if (action === 'jump') this.jumpAsked = true;
  },
  beginFrame(): void {
    this.jumpNow = this.jumpAsked;
    this.jumpAsked = false;
  },
  setNavigationMove(x: number, y: number): void {
    const length = Math.hypot(x, y);
    this.navX = length > 1 ? x / length : x;
    this.navY = length > 1 ? y / length : y;
  },
  setNavigationSprint(active: boolean): void {
    this.sprint = active;
  },
  holdMovement(): void {},
  isDown(action: string): boolean {
    return action === 'sprint' && this.sprint;
  },
  justPressed(action: string): boolean {
    return action === 'jump' && this.jumpNow;
  },
};
const navigator = quietly(() => new TapNavigator(player, camera, input as never, navGrid));
const strides = new FrameStrides();

// Nobody else in the park: every child of the crowd and their pets out of the world.
let outOfThePark = 0;
physics.flush();
physics.world.forEachCollider((collider) => {
  const what = physics.infoOf(collider)?.what ?? '';
  if (what.startsWith('child: ') || what.startsWith('pet of ')) {
    collider.setEnabled(false);
    outOfThePark += 1;
  }
});
if (outOfThePark === 0) throw new Error('pet-rig: found no crowd to take out of the park — has its naming changed?');

// Her eight pets, bought as a child buys them.
gameStore.hydrate({ v: SAVE_VERSION, at: 0, purchases: 0, game: {}, flags: {} });
gameStore.earn(10000);
const PET_IDS = ['pet.bunny', 'pet.kitten', 'pet.mouse', 'pet.puff', 'pet.ripika', 'pet.snakeMint', 'pet.snakeRainbow', 'toy.biscuit'];
for (const id of PET_IDS) {
  const spec = shopItem(id);
  if (!spec || gameStore.buy(spec).outcome !== 'kept') throw new Error(`pet-rig: could not buy ${id}`);
}
gameStore.setCarried(null);
const petUids = gameStore.get().inventory.filter((item) => PET_IDS.includes(item.id)).map((item) => item.uid);
if (petUids.length !== PET_IDS.length) throw new Error(`pet-rig: bought ${petUids.length} pets of ${PET_IDS.length}`);

const parade = quietly(() => new Parade(player, world, camera));
park.scene.add(parade.group);
parade.setNavGrid(navGrid);
world.attachParade(parade);
// Wired as `Game` wires it, where the build has the wiring.
const wiring = parade as unknown as { watchWayAhead?: (way: (out: number[], reach: number) => number) => void };
const navWay = navigator as unknown as { wayAhead?: (out: number[], reach: number) => number };
const wired = typeof wiring.watchWayAhead === 'function' && typeof navWay.wayAhead === 'function';
if (wired) wiring.watchWayAhead!((out, reach) => navWay.wayAhead!(out, reach));
// What there is to look at, as `Game` hands it over, where the build has any.
const looking = parade as unknown as { lookOutFor?: (notice: (x: number, z: number, reach: number, out: unknown[]) => void) => void };
if (looking.lookOutFor) {
  const { parkInterests } = (await import('../src/entities/parade/interests.ts')) as { parkInterests: (...args: unknown[]) => void };
  const known = new Map();
  looking.lookOutFor((x, z, reach, out) => parkInterests(world, world.interactZones(), terrainHeight, known, x, z, reach, out));
}
process.stderr.write(`pet-rig: ${outOfThePark} of the crowd out of the park; her tap route ${wired ? 'IS' : 'is NOT'} handed to her line (Game's wiring ${wired ? 'present' : 'absent on this build'})\n`);


/** One frame at `dt` seconds, in `Game.tick`'s order. */
const context = { dt: 1 / 60, timeScale: 1, elapsed: 0, input: input as never, playerPosition: player.position, cameraForward: camera.forward, frame: 0 };
function step(dt: number): void {
  context.dt = dt;
  context.elapsed += dt;
  context.frame += 1;
  input.beginFrame();
  strides.step(context as never, navigator, player, parade);
  // The camera on her, as the game keeps it: a pet off her screen may be brought along unseen.
  camera.snapToPlayer(player.position);
  camera.camera.updateMatrixWorld();
  parade.update(context as never);
  physics.step(dt);
}

/** The stick held along world `(dx, dz)`, solved against the camera's ground basis. */
function thumb(dx: number, dz: number): void {
  const r = camera.right;
  const f = camera.forward;
  const length = Math.hypot(dx, dz) || 1;
  const ux = dx / length;
  const uz = dz / length;
  const det = r.x * f.z - f.x * r.z;
  input.thumbX = (ux * f.z - f.x * uz) / det;
  input.thumbY = (r.x * uz - ux * r.z) / det;
  input.manualMoveActive = true;
}
function letGo(): void {
  input.thumbX = 0;
  input.thumbY = 0;
  input.manualMoveActive = false;
}

/**
 * The first `count` of her pets out, the rest in. **Awaited**: the store tells
 * its listeners in a microtask, so a run that never yields never changes who
 * is out — every count from 1 to 4 was measured with all four, until 25 Dec.
 */
async function letOut(count: number): Promise<void> {
  petUids.forEach((uid, i) => gameStore.setFollowing(uid, i < count));
  await Promise.resolve();
  // The poof of any that went in: never part of a run.
  for (let i = 0; i < 30; i += 1) step(1 / 60);
  const now = (parade as unknown as { members: unknown[] }).members.length;
  if (now !== count) throw new Error(`pet-rig: asked for ${String(count)} pets out and ${String(now)} are`);
}

/** Whether a pet took most of her walk last frame: her own move told the world so (`Physics.noteHeldUp`). */
const held = { now: false };
{
  let inHerMove = false;
  const herBody = (player as unknown as { body: { move: (...args: unknown[]) => void } }).body;
  const realMove = herBody.move.bind(herBody);
  herBody.move = (...args: unknown[]): void => {
    inHerMove = true;
    try {
      realMove(...args);
    } finally {
      inHerMove = false;
    }
  };
  const realNote = physics.noteHeldUp.bind(physics);
  physics.noteHeldUp = ((by, walker) => {
    if (inHerMove) held.now = true;
    realNote(by, walker);
  }) as typeof physics.noteHeldUp;
}

export { letOut, Vector3, quietly, PLAYER_RADIUS, KID_HEIGHT, gameStore, PARADE_MEMBER_RADIUS, DEFAULT_RULES, terrainHeight, park, world, physics, camera, player, navGrid, input, navigator, parade, petUids, wired, step, thumb, letGo, held, context, seededStream };
