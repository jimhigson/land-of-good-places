/**
 * **`check:start-work`** — opening the park does not do again what was done
 * when the park was made, counted, not timed.
 *
 * It opened in 6.6 s, of which most was questions with one answer for ever
 * (Jim, 27 Dec 2026: *"I think this is a question for park generation, not on
 * every boot"*). Each clause is one of them, coming back:
 *
 * - every answer the build asks for is read from the park file
 *   (`src/world/prebuilt/answers.ts`), none worked out;
 * - every far-away shape is read (`src/core/farShapes.ts`), none worked out;
 * - finding the nearest of a track's samples looks at few of them
 *   (`src/core/nearestSample.ts`), and finds the one a look at them all does;
 * - the physics engine is stepped only a few times, and the ball pit's balls
 *   are asleep for it.
 */
import './headless-canvas.mjs';
import { readFileSync } from 'node:fs';
import { FAR_SHAPES, provideFarShapes } from '../src/core/farShapes.ts';
import { NearestSample } from '../src/core/nearestSample.ts';
import { PARK_ANSWERS } from '../src/world/prebuilt/answers.ts';

provideFarShapes(JSON.parse(readFileSync('src/art/farShapes.json', 'utf8')));
const { Physics } = await import('../src/physics/Physics.ts');
let steps = 0;
let restless = 0;
const step = Physics.prototype.stepWorld;
Physics.prototype.stepWorld = function (this: InstanceType<typeof Physics>) {
  steps += 1;
  let awake = 0;
  // Asked of each: the engine's own list of active ones still has those just put to sleep.
  this.world.forEachRigidBody((body) => {
    if (body.isDynamic() && !body.isSleeping()) awake += 1;
  });
  if (awake > 200) restless += 1;
  step.call(this);
};

const { buildHeadlessPark } = await import('./park-harness.mts');
const { PARK_ANSWER_KEYS } = await import('../src/world/prebuilt/answers.ts');
const { batchParkStatics } = await import('../src/world/parkStatics.ts');
const { world } = buildHeadlessPark();
batchParkStatics(world);
const { layHerLatticeNow, playerNavGrid } = await import('../src/world/playerLattice.ts');
const { GARDEN_PLAY_BOUNDARY } = await import('../src/world/boundary.ts');
const garden = () => GARDEN_PLAY_BOUNDARY;
layHerLatticeNow(playerNavGrid({ physics: world.physics, spaceBounds: garden, routeConnectors: () => world.building.connectors.all }), garden);

const failures: string[] = [];
const unread = PARK_ANSWER_KEYS.filter((key) => !PARK_ANSWERS.read.includes(key));
if (PARK_ANSWERS.computed.length > 0 || unread.length > 0) {
  failures.push(`the build worked out [${PARK_ANSWERS.computed.join(', ')}] and did not read [${unread.join(', ')}] from the park file: \`pnpm run save:park-answers\``);
}
if (FAR_SHAPES.computed > 0 || FAR_SHAPES.read < 100) {
  failures.push(`${FAR_SHAPES.computed} far-away shapes were worked out and ${FAR_SHAPES.read} read: \`pnpm run save:far-shapes\``);
}
const LOOKED = 3_000_000;
const looked = NearestSample.looked;
if (looked > LOOKED || looked === 0) failures.push(`${looked} track samples were looked at (at most ${LOOKED}, and more than none)`);
// A track-like line, and points on it, beside it, far off and exactly between two of it.
const turns = Array.from({ length: 1500 }, (_, i) => (i / 1500) * Math.PI * 2);
const xs = turns.map((a) => Math.cos(a) * (80 + 9 * Math.sin(5 * a)));
const zs = turns.map((a) => Math.sin(a) * (70 + 7 * Math.cos(3 * a)));
const line = new NearestSample([...xs, ...xs], [...zs, ...zs]);
let differ = 0;
for (let k = 0; k < 4000; k += 1) {
  const i = (k * 7) % 1499;
  const off = (k % 5) * 6;
  const x = (xs[i]! + xs[i + 1]!) / 2 + off;
  const z = (zs[i]! + zs[i + 1]!) / 2 - off * 1.7;
  let best = 0;
  for (let j = 1; j < xs.length; j += 1) if ((xs[j]! - x) ** 2 + (zs[j]! - z) ** 2 < (xs[best]! - x) ** 2 + (zs[best]! - z) ** 2) best = j;
  if (line.indexOf(x, z) !== best) differ += 1;
}
if (differ > 0) failures.push(`the nearest sample is not the one a look at all of them finds, ${differ} times in 4000`);
const STEPS = 90;
if (steps > STEPS || steps === 0) failures.push(`the physics engine was stepped ${steps} times (at most ${STEPS}, and more than none)`);
// Once awake, when the pile is laid for good (`BallPit.fitToWorld`).
if (restless !== 1) failures.push(`the ball pit's balls were awake for ${restless} of the engine's ${steps} steps, not the one they are laid in`);

console.log(
  `check:start-work: ${PARK_ANSWERS.read.length} answers and ${FAR_SHAPES.read} far-away shapes read, ${PARK_ANSWERS.computed.length + FAR_SHAPES.computed} worked out; ` +
    `${looked} track samples looked at; ${steps} physics steps, ${restless} with the ball pit awake.`,
);
if (failures.length > 0) {
  for (const failure of failures) console.error(`check:start-work FAILED: ${failure}`);
  process.exit(1);
}
process.exit(0);
