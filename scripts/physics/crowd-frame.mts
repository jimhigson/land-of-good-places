/**
 * **What everybody's collision costs a frame** (#891): the real park (seed 5),
 * the real crowd (`NPC_COUNT` children, their pets, the pinned children's
 * named pets) and her full parade (`MAX_PARADE_VISIBLE` companions) following
 * her about, stepped in `Game.tick`'s order with the physics step after
 * everybody has moved.
 *
 * Jim's budget, 8 Dec: a tenth of a frame at 120 fps — 0.83 ms — for
 * collision between the player and everybody else. Timed here:
 *
 * - **walks**: every crowd/pet/companion body's move (`CrowdBody.walk`) —
 *   the quick path and the controller's sweeps;
 * - **put-downs**: `CrowdBody.putDown` (spawn, doors, off seats);
 * - **after the step**: each character body's `afterStep` (carried, pushed
 *   out), run by `Physics.step`;
 * - and her own controller's move, for scale.
 *
 * `--frames=N` (default 1200), `--still` keeps her standing, `--every-frame`
 * steps every child every frame (simulation LOD off: the whole crowd on
 * screen at once, the worst case).
 */
import '../headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { IsoCamera } from '../../src/core/IsoCamera.ts';
import { Player } from '../../src/entities/Player.ts';
import { Parade } from '../../src/entities/parade/Parade.ts';
import { MAX_PARADE_VISIBLE } from '../../src/entities/parade/paradeCap.ts';
import { CrowdBody } from '../../src/entities/npc/crowdBody.ts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { gameStore } from '../../src/state/index.ts';
import { SAVE_VERSION } from '../../src/state/save.ts';
import { SHOP_ITEMS, shopItem } from '../../src/world/building/shops/catalogue.ts';
import { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } from '../../src/world/entrance/layout.ts';

const FRAMES = Number(process.argv.find((a) => a.startsWith('--frames='))?.split('=')[1] ?? 1200);
const STILL = process.argv.includes('--still');
const EVERY_FRAME = process.argv.includes('--every-frame');
const DT = 1 / 120;

const park = quietly(() => buildHeadlessPark());
const { world } = park;
const physics = world.physics;
const camera = new IsoCamera();
if (EVERY_FRAME) world.npcs.simLod.enabled = false;
// The bus's passengers are let go where they stand: without the arrival
// running, they would sit held all session, and the crowd walking is the cost.
let released = 0;
for (const kid of world.npcs.all) {
  if (!kid.scripted) continue;
  kid.endScripted();
  released += 1;
}

// ------------------------------------------------------------- instruments
let walkUs = 0;
let walks = 0;
let putDownUs = 0;
let afterUs = 0;
let afters = 0;
let herUs = 0;
const now = (): number => performance.now() * 1000;
/** Inside a crowd body's walk: a controller move there is the crowd's, not hers. */
let inWalk = 0;
const realWalk = CrowdBody.prototype.walk;
CrowdBody.prototype.walk = function (this: CrowdBody, ...args: Parameters<typeof realWalk>): void {
  const t = now();
  inWalk += 1;
  try {
    realWalk.apply(this, args);
  } finally {
    inWalk -= 1;
  }
  walkUs += now() - t;
  walks += 1;
};
const realPutDown = CrowdBody.prototype.putDown;
CrowdBody.prototype.putDown = function (this: CrowdBody, ...args: Parameters<typeof realPutDown>) {
  const t = now();
  const out = realPutDown.apply(this, args);
  putDownUs += now() - t;
  return out;
};
const realAfter = CharacterBody.prototype.afterStep;
CharacterBody.prototype.afterStep = function (this: CharacterBody): void {
  const t = now();
  realAfter.call(this);
  afterUs += now() - t;
  afters += 1;
};
const realMove = CharacterBody.prototype.move;
CharacterBody.prototype.move = function (this: CharacterBody, ...args: Parameters<typeof realMove>): void {
  if (inWalk > 0) return realMove.apply(this, args);
  const t = now();
  realMove.apply(this, args);
  herUs += now() - t;
};

// ---------------------------------------------------------------- the game
const player = quietly(() => new Player(world.collision, camera, new Vector3(0, 0, 0), true));
park.scene.add(player.group);
quietly(() => world.attachPlayer(player));
quietly(() => player.teleport(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z + 6));

gameStore.hydrate({ v: SAVE_VERSION, at: 0, purchases: 0, game: {}, flags: {} });
gameStore.earn(100000);
const pets = SHOP_ITEMS.filter((item) => item.kind === 'pet').map((item) => item.id);
let bought = 0;
for (const id of pets) {
  if (bought >= MAX_PARADE_VISIBLE) break;
  const spec = shopItem(id);
  if (spec && gameStore.buy(spec).outcome === 'kept') bought += 1;
}
gameStore.setCarried(null);
const parade = quietly(() => new Parade(player as never, world.collision, camera));
park.scene.add(parade.group);

const input = {
  moveX: 0, moveY: 0, manualMoveActive: false, sprint: false,
  isDown(): boolean { return false; },
  justPressed(): boolean { return false; },
  takeInteractPress(): boolean { return false; },
  setNavigationMove(): void {}, setNavigationSprint(): void {},
};
const context = { dt: DT, elapsed: 0, input, playerPosition: player.position, cameraForward: camera.forward, frame: 0 };

/** Walks her round a ten-metre circle, a lap every twelve seconds, steering by the camera's axes. */
function steer(t: number): void {
  if (STILL) {
    input.moveX = 0;
    input.moveY = 0;
    return;
  }
  const a = (t / 12) * Math.PI * 2;
  const ux = Math.cos(a);
  const uz = Math.sin(a);
  const r = camera.right;
  const f = camera.forward;
  const det = r.x * f.z - f.x * r.z;
  input.moveX = (ux * f.z - f.x * uz) / det;
  input.moveY = (r.x * uz - ux * r.z) / det;
}

let travelled = 0;
const last = new Vector3();
const frameUs: number[] = [];
const stepUs: number[] = [];
const WARM = 120;
for (let frame = 0; frame < FRAMES + WARM; frame += 1) {
  if (frame === WARM) {
    walkUs = 0; walks = 0; putDownUs = 0; afterUs = 0; afters = 0; herUs = 0;
    CrowdBody.counts.quick = 0; CrowdBody.counts.swept = 0; CrowdBody.counts.still = 0;
  }
  context.dt = DT;
  context.elapsed += DT;
  context.frame += 1;
  steer(context.elapsed);
  last.copy(player.position);
  const t0 = now();
  quietly(() => world.update(context as never));
  quietly(() => player.update(context as never));
  quietly(() => parade.update(context as never));
  const t1 = now();
  physics.step(DT);
  const t2 = now();
  if (frame >= WARM) {
    travelled += Math.hypot(player.position.x - last.x, player.position.z - last.z);
    frameUs.push(t2 - t0);
    stepUs.push(t2 - t1);
  }
}

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? NaN;
const people = world.npcs.all.length;
const c = CrowdBody.counts;
const moves = c.quick + c.swept + c.still;
const perFrame = (us: number): string => `${(us / FRAMES).toFixed(1)} µs`;
console.log(`crowd-frame — seed ${process.env.LGP_SEED ?? 'default'}, ${FRAMES} frames at ${(1 / DT).toFixed(0)} fps, she ${STILL ? 'stands still' : 'walks a 10 m circle'}${EVERY_FRAME ? ', every child stepped every frame' : ''}`);
console.log(`  ${people} children (crowd and residents; ${released} let off the bus at once), ${bought} companions in her parade; she walked ${travelled.toFixed(1)} m`);
console.log(`  body moves a frame: ${(moves / FRAMES).toFixed(1)} — quick ${((100 * c.quick) / Math.max(1, moves)).toFixed(0)}%, controller ${((100 * c.swept) / Math.max(1, moves)).toFixed(0)}%, still ${((100 * c.still) / Math.max(1, moves)).toFixed(0)}%`);
console.log(`  walks (crowd, pets, companions):   ${perFrame(walkUs)} a frame (${(walkUs / Math.max(1, walks)).toFixed(1)} µs a walk)`);
console.log(`  put-downs:                         ${perFrame(putDownUs)} a frame`);
console.log(`  after the step (every body):       ${perFrame(afterUs)} a frame (${(afterUs / Math.max(1, afters)).toFixed(1)} µs a body)`);
console.log(`  her own controller:                ${perFrame(herUs)} a frame`);
console.log(`  character collision, all told:     ${perFrame(walkUs + putDownUs + afterUs + herUs)} a frame — budget 830 µs`);
console.log(`  (whole frame median ${median(frameUs).toFixed(0)} µs, physics step median ${median(stepUs).toFixed(0)} µs)`);
