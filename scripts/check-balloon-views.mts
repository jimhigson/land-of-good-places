/**
 * **What the balloon ride shows, all the way round** — a whole ride driven
 * headless from the press to her feet back on the deck, every frame of every
 * view measured (`world/balloon/views.ts`), and the ways out tried from each.
 *
 * ```
 * pnpm run check:balloon-views
 * ```
 *
 * 1. **A flight left to itself**, on a phone held upright and on a wide screen:
 *    all four views come, none for less than a glance; in each from outside the
 *    balloon is in the picture (in the close one she is, and the burner), with
 *    nothing solid between, and the eye is not in anything; the one from above
 *    never moves, and the balloon goes through its middle along the long side.
 *    Control first: the same measures with the eye turned aside, moved, and put
 *    behind a wall must find fault.
 * 2. **A press** goes through the views; **looking round** goes to her eyes.
 * 3. **The parachute** from every view, and **landing**: on her own feet, seen
 *    from her own eyes last.
 * 4. **Let go half way round**: down on the deck at once.
 */
import './headless-canvas.mjs';
import { PerspectiveCamera, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { Player } from '../src/entities/Player.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { Parade } from '../src/entities/parade/Parade.ts';
import { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } from '../src/world/entrance/layout.ts';
import { BALLOON_BASKET_HALF_WIDTH, BALLOON_ENVELOPE_RADIUS, BALLOON_HEIGHT, BALLOON_RIM_TOP, BALLOON_THROAT_Y } from '../src/art/models/hotAirBalloon.ts';
import { BURNER_MOUTH_Y } from '../src/art/models/balloonBurner.ts';
import { BalloonFlight } from '../src/world/balloon/BalloonFlight.ts';
import type { BalloonView } from '../src/world/balloon/views.ts';
import { groundRadiusAt, planetRadiusAt, terrainHeight } from '../src/world/terrain.ts';
import { PARK_SEED } from '../src/world/parkManifest.ts';

/** The shortest a view may last, seconds, but for one that something got in the way of. */
const A_GLANCE = 3;
/** The balloon's miss of the middle in the view from above, as a share of half the screen. */
const THROUGH_THE_MIDDLE = 0.12;
/** Something may be between for this long before the view is left, seconds, and a frame. */
const BLOCKED_FOR = 0.5;
const SCREENS = [
  { name: 'phone, upright', width: 390, height: 844 },
  { name: 'wide', width: 1280, height: 720 },
] as const;

const problems = new Map<string, number>();
const fail = (why: string): void => void problems.set(why, (problems.get(why) ?? 0) + 1);
const say = (line: string): void => void process.stdout.write(`${line}\n`);

// The gusts go by the hour of the day the ride is boarded: held, so that every run flies the same flights.
const HOUR = Number(process.env['BALLOON_VIEWS_MOMENT'] ?? 100) * 1000;
performance.now = () => HOUR;

const { world, scene } = quietly(() => buildHeadlessPark());
const { physics, balloon } = world;
if (!balloon) {
  process.stderr.write(`check:balloon-views — park ${PARK_SEED} has no balloon deck: nothing flown, nothing asserted\n`);
  process.exit(1);
}
const { site } = balloon;
const camera = new IsoCamera();
const player = quietly(() => new Player(physics, camera, new Vector3(ENTRANCE_PLAYER_X, 0, ENTRANCE_PLAYER_Z)));
scene.add(player.group);
world.attachPlayer(player as never);
const parade = new Parade(player as never, world, camera);
scene.add(parade.group);
world.attachParade(parade);
const input = {
  moveX: 0,
  moveY: 0,
  moveAmount: 0,
  manualMoveActive: false,
  isDown: () => false,
  justPressed: () => false,
  setMouseCaptureActive: (): void => {},
  setNavigationMove: (): void => {},
  setNavigationSprint: (): void => {},
};
const DT = 1 / 30;
let elapsed = 1000;
/** The whole park going on round it, for the flight left to itself; only she and the balloon for the rest, which is a great deal quicker. */
let wholePark = true;
function tick(seconds: number, each?: () => boolean | void): void {
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    elapsed += DT;
    const context = { dt: DT, elapsed, frame: Math.round(elapsed * 30), input, playerPosition: player.position, cameraForward: camera.forward };
    player.update(context as never);
    if (wholePark) {
      world.update(context as never);
      parade.update(context as never);
    } else balloon!.update(context as never);
    physics.step(DT);
    if (each?.() === true) return;
  }
}
const root = balloon.group.getObjectByName('hotAirBalloon:envelope')!.parent!;
const LONGEST = BalloonFlight.secondsFor(balloon.plannedRoute()) + 40;

/** Where a point of the balloon's own is on the screen: −1 to 1 each way, or null behind the eye. */
/** Her own eyes: no corner pole stands nearer the middle than this share of half the screen. A swing as it brakes brings one in to 0.63 for a moment. */
const POLE_CLEAR = 0.5;
function onScreen(eye: PerspectiveCamera, x: number, y: number, z: number): Vector3 | null {
  const p = root.localToWorld(new Vector3(x, y, z));
  const inFront = p.clone().sub(eye.getWorldPosition(new Vector3())).dot(eye.getWorldDirection(new Vector3())) > 0;
  return inFront ? p.project(eye) : null;
}
/** Where the nearest of the burner's corner poles stands across the middle of the screen, if one does; or null. */
function poleInTheMiddle(eye: PerspectiveCamera): number | null {
  eye.updateMatrixWorld(true);
  const corner = BALLOON_BASKET_HALF_WIDTH - 0.09;
  let found: number | null = null;
  for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
    // flat-ok: up a pole, in the balloon's own frame
    for (let y = BALLOON_RIM_TOP; y < BALLOON_THROAT_Y; y += 0.3) {
      const p = onScreen(eye, sx * corner, y, sz * corner);
      if (p && Math.abs(p.x) < POLE_CLEAR && Math.abs(p.y) < 1 && (found === null || Math.abs(p.x) < Math.abs(found))) found = p.x;
    }
  }
  return found;
}
/** What is wrong with a picture from outside, or null. `blocked` comes apart: it is allowed for a moment. */
function wrongWith(view: BalloonView, eye: PerspectiveCamera): { framed: string | null; blocked: boolean } {
  eye.updateMatrixWorld(true);
  const at = eye.position;
  // flat-ok: points of the balloon, in its own frame
  const wanted: [string, number, number, number][] =
    view === 'close'
      ? [['her head', 0, 1.9, 0], ['the basket', 0, 0.8, 0], ['the burner', 0, BURNER_MOUTH_Y, 0]]
      : [['the basket', 0, 0.6, 0], ['the crown', 0, BALLOON_HEIGHT, 0], ['one side', BALLOON_ENVELOPE_RADIUS, BALLOON_THROAT_Y + 5, 0], ['the other', -BALLOON_ENVELOPE_RADIUS, BALLOON_THROAT_Y + 5, 0]];
  let framed: string | null = null;
  // From above it comes in over one edge and goes out over the other: it is the middle that counts there.
  if (view !== 'above') {
    for (const [what, x, y, z] of wanted) {
      const p = onScreen(eye, x, y, z);
      if (!p || Math.abs(p.x) > 0.98 || Math.abs(p.y) > 0.98) framed = `${what} is out of the picture`;
    }
  }
  if (planetRadiusAt(at.x, at.y, at.z) < groundRadiusAt(at.x, at.z) + 0.5) framed = 'the eye is in the ground';
  const to = root.localToWorld(new Vector3(0, view === 'above' ? BALLOON_HEIGHT + 2.5 : view === 'close' ? 3.4 : BALLOON_THROAT_Y + 5, 0));
  to.addScaledVector(at.clone().sub(to).normalize(), view === 'close' ? 2.6 : view === 'above' ? 0 : BALLOON_ENVELOPE_RADIUS + 2.5);
  return { framed, blocked: !physics.sweepClear(0.25, at.x, at.y, at.z, to.x, to.y, to.z, { people: false }) };
}

function board(): boolean {
  if (player.riding) player.letGo();
  tick(1.5);
  tick(LONGEST, () => balloon!.interactZones().some((zone) => zone.id === 'hotAirBalloon-basket'));
  const boarded = world.boardStallRide('hotAirBalloon');
  if (!boarded) fail('the balloon would not take her');
  tick(10, () => balloon!.flight.phase !== 'moored');
  return boarded;
}
const press = (id: string): boolean => {
  const action = balloon!.interactZones()[0]?.actions?.().find((each) => each.id === id || each.label === id);
  action?.run();
  return action !== undefined;
};

// ------------------------------------------------------------ 1. a flight left to itself

let controlled = false;
/** The same measures, of a picture spoiled on purpose: each must find fault. */
function controls(view: BalloonView, eye: PerspectiveCamera): void {
  if (controlled || view !== 'wide' || wrongWith(view, eye).framed || wrongWith(view, eye).blocked) return;
  controlled = true;
  const aside = eye.clone();
  aside.rotateY(0.9);
  const buried = eye.clone();
  buried.position.set(eye.position.x, terrainHeight(eye.position.x, eye.position.z) - 2, eye.position.z);
  // From all over the lawn, looking up: the castle, the hotel and the trees must be in the way of some.
  let behind = 0;
  let asked = 0;
  for (let x = -80; x <= 80; x += 10) {
    for (let z = -80; z <= 80; z += 10) {
      const low = eye.clone();
      low.position.set(x, terrainHeight(x, z) + 1.2, z);
      asked += 1;
      if (wrongWith(view, low).blocked) behind += 1;
    }
  }
  const found = [wrongWith(view, aside).framed, wrongWith(view, buried).framed, behind > 0 ? `something in the way from ${behind} of ${asked} places` : null];
  say(`  control: turned aside: ${found[0]}; sunk: ${found[1]}; from the lawn: ${found[2]}`);
  if (found.some((each) => each === null)) fail('control: a spoiled picture was passed — the measures below mean nothing');
}

for (const { name, width, height } of SCREENS) {
  balloon.resize(width, height);
  wholePark = name === 'wide';
  if (!board()) break;
  const seen = new Map<BalloonView, number>();
  const order: string[] = [];
  let view: BalloonView = 'eyes';
  let since = 0;
  let blockedFor = 0;
  let still: Vector3 | null = null;
  let nearest = Infinity;
  let across = 0;
  let entered = 0;
  let last = 0;
  const leave = (): void => {
    if (view === 'above') {
      if (nearest > THROUGH_THE_MIDDLE) fail(`${name}: from above, the balloon missed the middle by ${nearest.toFixed(2)} of half the screen`);
      if (entered > -0.7 || last < 0.5) fail(`${name}: from above, it did not come in at one end and go out at the other (${entered.toFixed(2)} to ${last.toFixed(2)})`);
      say(`  ${name}: from above, ${across.toFixed(1)} s, through the middle within ${nearest.toFixed(3)}, from ${entered.toFixed(2)} to ${last.toFixed(2)} along the long side`);
    }
    if (since < A_GLANCE && blockedFor === 0) fail(`${name}: ${view} for only ${since.toFixed(1)} s`);
    // From outside, cut short because something came between: said, so that a park full of it is noticed.
    else if (since < A_GLANCE) order.push('(cut short)');
  };
  tick(LONGEST, () => {
    if (balloon.flight.phase === 'moored') return true;
    const eye = balloon.viewCamera;
    if (!eye) return false;
    if (balloon.view !== view) {
      leave();
      view = balloon.view;
      since = 0;
      blockedFor = 0;
      still = null;
      nearest = Infinity;
      across = 0;
      order.push(view);
    }
    since += DT;
    seen.set(view, (seen.get(view) ?? 0) + DT);
    if (balloon.showsHer !== (view !== 'eyes')) fail(`${name}: ${view}: she is ${balloon.showsHer ? '' : 'not '}drawn`);
    if (view === 'eyes') {
      const pole = poleInTheMiddle(eye);
      if (pole !== null) fail(`${name}: a corner pole stands in the middle of what she sees, ${pole.toFixed(2)} of half the screen across`);
      return false;
    }
    controls(view, eye);
    const { framed, blocked } = wrongWith(view, eye);
    if (framed) fail(`${name}: ${view}: ${framed}`);
    blockedFor = blocked ? blockedFor + DT : 0;
    if (blockedFor > BLOCKED_FOR) fail(`${name}: ${view}: something solid between it and the balloon for over ${BLOCKED_FOR} s`);
    if (view === 'above') {
      // The middle of the balloon, over the point it crosses.
      const p = onScreen(eye, 0, BALLOON_HEIGHT * 0.52, 0);
      if (!p) return false;
      const [long, short] = width > height ? [p.x, p.y] : [p.y, p.x];
      if (!still) {
        still = eye.position.clone();
        entered = long;
      } else if (still.distanceTo(eye.position) > 1e-6) fail(`${name}: the view from above moved`);
      across += DT;
      last = long * Math.sign(-entered);
      nearest = Math.min(nearest, Math.hypot(long, short));
      entered = entered > 0 ? -entered : entered;
    }
    return false;
  });
  const total = [...seen.values()].reduce((a, b) => a + b, 0);
  say(`  ${name}: ${total.toFixed(0)} s: ${['eyes', ...order].join(', ')}`);
  for (const each of ['eyes', 'close', 'wide', 'above'] as const) if ((seen.get(each) ?? 0) < A_GLANCE) fail(`${name}: ${each} never came, or hardly (${(seen.get(each) ?? 0).toFixed(1)} s)`);
  if (view !== 'eyes') fail(`${name}: it came down seen from ${view}, not from her eyes`);
  tick(4);
  const off = Math.hypot(player.position.x - site.x, player.position.z - site.z);
  if (player.riding) fail(`${name}: she is still riding after the landing`);
  if (off > balloon.deckRadius) fail(`${name}: she was put down ${off.toFixed(2)} m from the deck's middle`);
}
if (!controlled) fail('control: never made — no clean wide view to spoil');

// ------------------------------------------------------------ 2. a press, and looking round
wholePark = false;

/** On to `view` by the press; whether it came. */
function pressTo(view: BalloonView): boolean {
  for (let i = 0; i < 40 && balloon!.view !== view; i += 1) {
    if (!press('view')) return false;
    if (balloon!.view !== view) tick(1);
  }
  return balloon!.view === view;
}
if (board()) {
  tick(25);
  for (const view of ['close', 'wide', 'above', 'eyes'] as const) if (!pressTo(view)) fail(`a press never came to ${view}`);
  pressTo('close');
  const eyes = balloon.rideView!;
  const lookedFrom = balloon.view;
  // A finger's drag, as the camera takes it: the view turned by hand.
  (eyes as unknown as { yaw: number }).yaw += 0.3;
  tick(0.2);
  if (balloon.view !== 'eyes') fail(`looking round from ${lookedFrom} left her watching from ${balloon.view}`);
  say(`  a press goes through close, wide, above and eyes; looking round from ${lookedFrom} goes to ${balloon.view}`);
}

// ------------------------------------------------------------ 3. the parachute, from every view

for (const view of ['eyes', 'close', 'wide', 'above'] as const) {
  if (!board()) break;
  tick(24);
  if (!pressTo(view)) {
    fail(`the parachute from ${view}: could not get to it`);
    continue;
  }
  if (!press('Use parachute')) fail(`from ${view}: no "Use parachute" on offer`);
  tick(0.2);
  if (!balloon.parachuting) fail(`from ${view}: she did not jump`);
  tick(70, () => !player.riding);
  if (player.riding) fail(`from ${view}: she never came down`);
}
say('  the parachute: jumped from every view, and down');
// With the jump button on the screen there is one way out, and changing the view is still on its own key.
if (board()) {
  tick(24);
  balloon.jumpButtonOnScreen = true;
  const offered = balloon.interactZones()[0]?.actions?.() ?? [];
  if (offered.length !== 1 || offered[0]!.id !== 'view' || offered[0]!.second !== true) fail(`with the jump button on the screen the chips are ${offered.map((each) => each.label).join(', ') || 'none'}`);
  balloon.jumpButtonOnScreen = false;
  // ---------------------------------------------------------- 4. let go
  player.letGo();
  tick(1.5);
  const back = Math.hypot(player.position.x - site.x, player.position.z - site.z);
  say(`  let go on the way: ${player.riding ? 'STILL RIDING' : 'off'}, ${back.toFixed(2)} m from the deck's middle; balloon back for another: ${balloon.interactZones().some((zone) => zone.id === 'hotAirBalloon-basket')}`);
  if (player.riding || back > balloon.deckRadius) fail('let go on the way, she was not put down on the deck');
  if (!balloon.interactZones().some((zone) => zone.id === 'hotAirBalloon-basket')) fail('let go on the way, the balloon did not come back to its deck');
}

for (const [problem, times] of problems) console.error(`  ✗ ${problem}${times > 1 ? ` (${times} frames)` : ''}`);
say(problems.size ? `check:balloon-views FAILED — ${problems.size} problem(s)` : 'check:balloon-views OK');
process.exit(problems.size ? 1 : 0);
