/**
 * **`check:penguin-house`: feeding time can be won and only by feeding all six,
 * and nobody can get stuck in there.** Built from the room itself
 * (`world/penguinHouse/room.ts`) in a physics world of its own.
 */
import './headless-canvas.mjs';
import { Group } from 'three';
import { Rng } from '../src/core/mathUtils.ts';
import { Physics } from '../src/physics/Physics.ts';
import { FeedingGame, landing } from '../src/world/penguinHouse/feedingGame.ts';
import { PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, fenceZ } from '../src/world/penguinHouse/layout.ts';
import type { Penguin } from '../src/world/penguinHouse/Penguins.ts';
import { furnishPenguinRoom, Penguins } from '../src/world/penguinHouse/room.ts';

let failures = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
};

const physics = new Physics();
const roomRoot = new Group();
roomRoot.position.set(PENGUIN_ORIGIN_X, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z);
furnishPenguinRoom({ roomRoot, physics });
roomRoot.updateMatrixWorld(true);
const penguins = new Penguins(physics);
physics.step(1 / 60);

// ------------------------------------------------------------ feeding time
console.log('Feeding time');
const HAND = { x: 0.4, y: 1.6, z: fenceZ(0) + 0.6 };
const DT = 1 / 30;
type Thrower = (game: FeedingGame, rng: Rng) => { x: number; z: number } | null;
/** Where a child might throw, from the worst thrower to the best. */
const THROWERS: Record<string, Thrower> = {
  'throws anywhere': (_, rng) => ({ x: rng.range(-9, 4), z: rng.range(-7, 1.5) }),
  'always the same place': () => ({ x: -3, z: 0 }),
  'straight at a hungry one': (game, rng) => rng.pick(game.hungry as Penguin[]),
  'waits for each to be eaten': (game, rng) => (game.fish.length === 0 ? rng.pick(game.hungry as Penguin[]) : null),
};
const LONGEST = 240;
for (const [what, thrower] of Object.entries(THROWERS)) {
  const took: number[] = [];
  const threw: number[] = [];
  const last = new Map<string, number>();
  let early = 0;
  for (let seed = 1; seed <= 8; seed += 1) {
    const rng = new Rng(seed * 7919);
    penguins.settle();
    for (let t = 0; t < seed * 3; t += DT) {
      penguins.update(DT, { x: 0, z: 3.2, along: null });
      physics.step(DT);
    }
    const game = new FeedingGame(penguins);
    game.start();
    let t = 0;
    let thrown = 0;
    let final = '';
    let next = 0;
    while (t < LONGEST && !game.won) {
      if (t >= next && game.ready) {
        const at = thrower(game, rng);
        if (at && game.throwTo(HAND, at.x, at.z)) thrown += 1;
        next = t + rng.range(0.5, 1.6);
      }
      if (game.hungry.length === 1) final = game.hungry[0]!.look.id;
      game.update(DT);
      penguins.update(DT, { x: 0, z: 3.2, along: null });
      physics.step(DT);
      t += DT;
      if (game.won && penguins.all.some(({ eaten }) => eaten === 0)) early += 1;
    }
    took.push(game.won ? t : Infinity);
    threw.push(thrown);
    last.set(final, (last.get(final) ?? 0) + 1);
    if (!game.won) console.log(`    seed ${seed}: still hungry: ${game.hungry.map((one) => `${one.look.id} ${one.doing} at (${one.x.toFixed(1)}, ${one.y.toFixed(1)}, ${one.z.toFixed(1)})`).join('; ')}; fish at ${game.fish.map(({ x, z }) => `(${x.toFixed(1)}, ${z.toFixed(1)})`).join(' ')}`);
    game.stop();
  }
  say(took.every(Number.isFinite), `${what}: all six fed in ${took.map((t) => t.toFixed(0)).join(', ')} s, with ${threw.join(', ')} fish; last to eat: ${[...last].map(([id, n]) => `${id} ${n}`).join(', ')}`);
  say(early === 0, `${what}: won with nobody hungry, ${early} times otherwise`);
}
void landing;

process.exitCode = failures > 0 ? 1 : 0;
console.log(failures === 0 ? 'check:penguin-house: ok' : `check:penguin-house: ${failures} clause(s) FAILED`);
