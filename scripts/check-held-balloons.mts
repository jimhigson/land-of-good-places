/**
 * **`check:held-balloons`: every balloon string ends in her hand, and no
 * balloon stays inside anything.** Jim, 26 December 2026: *"baloon strings and
 * balloons themselves need better modelling using real physics, with string
 * always going to the hand and the baloon floating realistically"*; and next day
 * *"The balloon strings go through the player's head or hair sometimes"*.
 *
 * ```
 * pnpm run check:held-balloons
 * MUTATE=hand pnpm run check:held-balloons    # her arm moves once more after the strings are done: must go red
 * MUTATE=walls pnpm run check:held-balloons   # nothing solid is asked for: must go red
 * MUTATE=lift pnpm run check:held-balloons    # a hand that is not the drawn one (a child 5 cm taller): must go red
 * MUTATE=her pnpm run check:held-balloons     # nothing of her keeps a string out: must go red
 * ```
 *
 * The game's own `Player` and `HeldBalloons` in the built park. How the strings
 * and balloons themselves move is `test/entities/balloonBunch.test.ts`.
 */
import './headless-canvas.mjs';
import { PerspectiveCamera, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { KID_HAND_DROP } from '../src/art/models/kid.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { HeldBalloons } from '../src/entities/HeldBalloon.ts';
import { STRING_POINTS } from '../src/entities/balloonBunch.ts';
import { ASK_PAST_PEOPLE, type Physics } from '../src/physics/Physics.ts';
import { Player } from '../src/entities/Player.ts';
import { KidShape } from '../src/entities/kidShape.ts';
import { WornHat } from '../src/entities/WornHat.ts';
import { BALLOON_KINDS } from '../src/art/models/balloons.ts';
import { gameStore, type HairStyle } from '../src/state/index.ts';
import { DrawnGirl, lookThrough, type Through } from './string-through-her.mts';

const MUTATE = process.env['MUTATE'] ?? '';
if (!['', 'hand', 'walls', 'lift', 'her'].includes(MUTATE)) throw new Error(`MUTATE=${MUTATE}: the mutations are 'hand', 'walls', 'lift' and 'her'`);
if (MUTATE) console.log(`  note: MUTATED on purpose (${MUTATE}): this run must go red`);

if (MUTATE === 'her') KidShape.prototype.clear = () => false;

let failures = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
};

const { world } = quietly(() => buildHeadlessPark());
const { physics } = world;
physics.flush();
physics.stepWorld();

quietly(() => {
  for (const id of BALLOON_KINDS) {
    gameStore.buy({ id: `balloon.${id}`, kind: 'balloon', displayName: id, icon: '', category: 'balloons', shopId: 'balloons', price: 0 } as never);
  }
});

const camera = new IsoCamera();
const input = {
  moveX: 0, moveY: 0, manualMoveActive: true, jump: false, jumpPressed: false, sprint: false,
  isDown(a: string) { return (a === 'jump' && this.jump) || (a === 'sprint' && this.sprint); },
  justPressed(a: string) { return a === 'jump' && this.jumpPressed; },
  setNavigationMove() {}, setNavigationSprint() {},
};
let player = quietly(() => new Player(physics, camera, new Vector3(0, 0, 0)));
/** A park with nothing solid in it, for the control. */
const blind = new Proxy(physics, {
  get: (own, name) => (name === 'world' ? new Proxy(own.world, { get: (w, n) => (n === 'intersectionsWithShape' ? () => undefined : Reflect.get(w, n)) }) : Reflect.get(own, name)),
}) as Physics;
let held = quietly(() => new HeldBalloons(player, MUTATE === 'walls' ? blind : physics));
const eye = new PerspectiveCamera(20, 2, 0.1, 400);
eye.position.set(0, 40, 40);
eye.updateMatrixWorld();

const DT = 1 / 60;
let elapsed = 0;
let frame = 0;
const palm = new Vector3();
const spot = new Vector3();
let off = 0;
let ropes = 0;
let stretched = 0;
let loose = 0;
let bad = 0;
let frames = 0;
/** Seconds each balloon has had its middle inside something. */
const inside = BALLOON_KINDS.map(() => 0);
let insideFrames = 0;
let longest = 0;
let where = '';

/** One frame of the game: she moves, `pose` has her arms as a ride has them, the balloons follow. */
function step(moveX: number, moveY: number, pose?: () => void): void {
  input.moveX = moveX;
  input.moveY = moveY;
  elapsed += DT;
  frame += 1;
  const context = { dt: DT, elapsed, input, playerPosition: player.position, cameraForward: camera.forward, frame } as never;
  player.update(context);
  physics.step();
  pose?.();
  held.update(context, eye);
  if (MUTATE === 'hand') player.model.rightArm.rotation.x += 0.1;
  player.group.updateMatrixWorld(true);
  const arm = player.stringHand < 0 ? player.model.leftArm : player.model.rightArm;
  arm.localToWorld(palm.set(0, -KID_HAND_DROP + (MUTATE === 'lift' ? 0.05 : 0), 0));
  frames += 1;
  for (const [i, balloon] of held.bodies.entries()) {
    const s = balloon.string;
    const e = (STRING_POINTS - 1) * 3;
    off = Math.max(off, Math.hypot(s[0]! - palm.x, s[1]! - palm.y, s[2]! - palm.z));
    loose = Math.max(loose, balloon.knot.distanceTo(spot.set(s[e]!, s[e + 1]!, s[e + 2]!)));
    let long = 0;
    for (let k = 3; k < s.length; k += 3) long += Math.hypot(s[k]! - s[k - 3]!, s[k + 1]! - s[k - 2]!, s[k + 2]! - s[k - 1]!);
    const stretch = Math.abs(long / balloon.size.string - 1);
    ropes = Math.max(ropes, stretch);
    if (stretch > 0.02) stretched += 1;
    if (!Number.isFinite(long + balloon.knot.x + balloon.turn.w)) bad += 1;
    let what = '';
    balloon.middle(spot);
    const { EXCLUDE_SENSORS, EXCLUDE_DYNAMIC } = physics.R.QueryFilterFlags;
    physics.world.intersectionsWithPoint(spot, (c) => {
      what = physics.infoOf(c)?.what ?? 'something';
      return false;
    }, EXCLUDE_SENSORS | EXCLUDE_DYNAMIC, ASK_PAST_PEOPLE);
    inside[i] = what ? inside[i]! + DT : 0;
    if (what) insideFrames += 1;
    if (inside[i]! > longest) {
      longest = inside[i]!;
      where = ` (${what}, at ${spot.x.toFixed(1)}, ${spot.z.toFixed(1)})`;
    }
  }
}

player.teleport(6, 34, 0);
for (let i = 0; i < 60; i += 1) step(0, 0);
say(held.bodies.length === BALLOON_KINDS.length && player.stringHand === 1, `${held.bodies.length} balloons out, in her right hand`);

// Every way across the park from spots all over it, walking and running, with a jump on the way.
const SPOTS = [[6, 34], [14, 24], [20, 10], [-20, 10], [0, -25], [30, -10], [-30, -10], [10, -35]] as const;
for (const [x, z] of SPOTS) {
  for (let way = 0; way < 8; way += 1) {
    player.teleport(x, z, way);
    const along = Math.cos((way * Math.PI) / 4);
    const up = Math.sin((way * Math.PI) / 4);
    for (let i = 0; i < 150; i += 1) {
      input.sprint = i > 60;
      input.jump = input.jumpPressed = i === 90;
      step(along, up);
    }
    input.sprint = input.jump = input.jumpPressed = false;
    for (let i = 0; i < 40; i += 1) step(0, 0);
  }
}
const share = insideFrames / (frames * BALLOON_KINDS.length);
say(share < 0.01 && longest < 0.5, `${(share * 100).toFixed(1)}% of the time a balloon's middle is inside something solid (1 allowed), at most ${longest.toFixed(2)} s at a time (0.5 allowed: one that is caught is let through, back to her)${where}`);

// Any pose there is: her arms anywhere, another each frame, as rides and naps leave them.
player.teleport(6, 34, 0);
for (let i = 0; i < 400; i += 1) {
  step(0, 0, () => {
    for (const arm of [player.model.rightArm, player.model.leftArm]) arm.rotation.set(Math.sin(i * 0.31) * 3, Math.sin(i * 0.17), Math.cos(i * 0.23) * 2);
    player.model.root.rotation.x = Math.sin(i * 0.11) * 1.5;
  });
}
player.model.root.rotation.x = 0;

// And carried off: a door, a ride, another room.
for (let i = 0; i < 40; i += 1) {
  player.teleport(SPOTS[i % SPOTS.length]![0], SPOTS[i % SPOTS.length]![1], i);
  for (let k = 0; k < 5; k += 1) step(0, 0);
}

say(off < 0.01, `the strings end ${(off * 100).toFixed(2)} cm from the middle of her fist at worst, 1 cm allowed, over ${frames} frames`);
say(loose < 0.001, `and ${(loose * 100).toFixed(2)} cm from the balloon's knot, nought allowed`);
// 12 while there were three balloons: the fourth makes 14.5 of it, on one frame of 1/60 s with her hand going at twenty metres a second.
const off2 = stretched / (frames * BALLOON_KINDS.length);
say(off2 < 0.01 && ropes < 0.15, `a string is within 2% of its length but for ${(off2 * 100).toFixed(2)}% of the time (1 allowed), and ${(ropes * 100).toFixed(1)}% off at worst, her arms flung about (15 allowed, for one frame)`);
say(bad === 0, `${bad} frames with a number that is not one, must be 0`);

// Never through her: sharp turns, runs, stands and jumps, looked at against what is drawn of her.
const LOOKS: readonly (readonly [string, HairStyle, string | null, boolean])[] = [
  ['bunches', 'bunches', null, false],
  ['spiky', 'spiky', null, false],
  ['long hair and a sun hat', 'long', 'sun', false],
  ['her wheelchair', 'bob', null, true],
];
for (const [name, hairStyle, hat, wheelchair] of LOOKS) {
  held.dispose();
  Object.assign(gameStore.get().player, { hairStyle, wheelchair });
  player = quietly(() => new Player(physics, camera, new Vector3(6, 0, 34)));
  const worn = new WornHat(() => player.model.hatAnchor, () => player.model.hairHidesHat, (on) => player.model.setHatWorn(on));
  if (hat) quietly(() => gameStore.buy({ id: `hat.${hat}`, kind: 'hat', displayName: hat, icon: '', category: 'hats', shopId: 'hats', price: 0 } as never));
  gameStore.setWornHat(gameStore.get().inventory.find((item) => item.id === `hat.${hat}`)?.uid ?? null);
  await Promise.resolve();
  held = quietly(() => new HeldBalloons(player, physics));
  player.teleport(6, 34, 0);
  const onHead = (): void => worn.update({ dt: DT } as never);
  for (let i = 0; i < 60; i += 1) step(0, 0, onHead);
  const girl = new DrawnGirl(player.model.root);
  const sum: Through = { frames: 0, through: 0, face: 0, faceLongest: 0, faceNow: 0, parts: new Map() };
  for (let leg = 0; leg < 40; leg += 1) {
    const way = leg * 2.4;
    input.sprint = leg % 3 === 1;
    for (let i = 0; i < 24 + (leg % 5) * 6; i += 1) {
      input.jump = input.jumpPressed = leg % 6 === 2 && i === 10;
      step(leg % 7 === 6 ? 0 : Math.cos(way), leg % 7 === 6 ? 0 : Math.sin(way), onHead);
      if (i % 3 === 0) lookThrough(player, held, girl, sum);
    }
  }
  input.sprint = input.jump = input.jumpPressed = false;
  const drawn = !hat || worn.shape !== null;
  worn.dispose();
  const share = sum.through / sum.frames;
  say(drawn && share < 0.01, `${name}: a string is inside her in ${(share * 100).toFixed(1)}% of ${sum.frames} looks, 1 allowed${[...sum.parts].map(([part, n]) => ` (${part} ${n})`).join('')}`);
}

// Put away, she has none.
quietly(() => {
  for (const item of gameStore.get().inventory) if (item.kind === 'balloon') gameStore.setFollowing(item.uid, false);
});
await Promise.resolve();
for (let i = 0; i < 60; i += 1) step(0, 0);
say(held.bodies.length === 0 && player.stringHand === 0, `put away: ${held.bodies.length} balloons out, her hands are her own again`);

if (failures > 0) {
  console.error(`\n✗ check:held-balloons: ${failures} failed`);
  process.exit(1);
}
console.log('\n✓ check:held-balloons');
process.exit(0);
