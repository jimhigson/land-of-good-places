/**
 * **What is on show in the castle, round the Skyride's track** (`src/world/building/castleShow/`).
 *
 * On the park as built:
 *
 * 1. nothing on show comes nearer the cars' sweep than `SHOW_CLEARANCE`, and
 *    nothing hangs lower over the track than the windows' own heads;
 * 2. it is drawn from inside, from the air before either window, from the
 *    hall under it, and not from behind a wall;
 * 3. **she can always get out**: put anywhere in there her body fits, with no
 *    jetpack, the real player walks, hops and steps to a window and out of it
 *    onto the ground;
 * 4. a car coming through while she stands in its way moves her aside: it
 *    never passes through her, and she can walk on afterwards.
 * 5. every train goes through at one slow speed, eases into it and out of it
 *    with no jerk, is at its own speed everywhere else, and never comes near
 *    another, however they leave the station.
 */
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { RealPlayer } from './realPlayer.mts';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { PLAYER_RADIUS } from '../src/core/constants.ts';
import { CART_BODY_LENGTH, CART_ENVELOPE } from '../src/world/coaster/cart.ts';
import { CASTLE_WINDOWS, WINDOW_HEAD_Y, WINDOW_SILL_Y } from '../src/world/coaster/castleWindows.ts';
import { CASTLE_INNER_X, CASTLE_INNER_Z } from '../src/world/building/cruiserWindow.ts';
import { SHOW_CLEARANCE, SHOW_STAGE_GAP, SHOW_STAGE_Y, SHOW_TRENCH_Y } from '../src/world/building/castleShow/CastleShow.ts';
import { HALL_EASE, HALL_SPEED, TRAIN_SEAT_ALONG } from '../src/world/coaster/Coaster.ts';
import { castlePass } from '../src/world/building/castleShow/pass.ts';
import { castleToWorld, worldToCastle } from '../src/world/building/layout.ts';

const { world } = quietly(() => buildHeadlessPark());
const show = world.castleShow;
const pass = castlePass(world.coaster.route);
const wrong: string[] = [];
const said = (line: string): void => console.log(`check:castle-show: ${line}`);
if (!pass) {
  said('this park has no pass through the castle, so there is nothing on show and nothing to check.');
  process.exit(0);
}
const physics = world.physics;
physics.flush();
show.root.updateMatrixWorld(true);
const at = (x: number, y: number, z: number): Vector3 => castleToWorld(new Vector3(x, y, z), new Vector3());

// ---- 1. clear of the cars
let beside = Infinity;
let over = Infinity;
let triangles = 0;
let draws = 0;
const p = new Vector3();
const n = new Vector3();
show.root.traverse((node) => {
  const mesh = node as import('three').InstancedMesh;
  if (!mesh.isMesh) return;
  draws += 1;
  // Before the park is ready it is in the scene for whoever looks, so three has to be able to leave it out.
  if (!mesh.frustumCulled) wrong.push(`${mesh.name} is drawn wherever the camera looks`);
  const position = mesh.geometry.getAttribute('position');
  const count = mesh.isInstancedMesh ? mesh.count : 1;
  triangles += ((mesh.geometry.getIndex()?.count ?? position.count) / 3) * count;
  const matrix = mesh.matrixWorld.clone();
  for (let k = 0; k < count; k += 1) {
    if (mesh.isInstancedMesh) mesh.getMatrixAt(k, matrix), matrix.premultiply(mesh.matrixWorld);
    for (let i = 0; i < position.count; i += 1) {
      worldToCastle(p.fromBufferAttribute(position, i).applyMatrix4(matrix), n);
      const off = Math.abs(n.z - pass.zAt(n.x));
      if (n.y > 5.6 - CART_ENVELOPE.below - 0.4 && n.y < WINDOW_HEAD_Y) beside = Math.min(beside, off - CART_ENVELOPE.halfWidth);
      // flat-ok: castle-local, the frame the hall and the pass are laid out in
      if (off < CART_ENVELOPE.halfWidth + SHOW_CLEARANCE && n.y > 5.6) over = Math.min(over, n.y - (5.6 + CART_ENVELOPE.above));
    }
  }
});
said(`nearest thing beside the cars ${beside.toFixed(2)} m off, nearest over her eye ${over.toFixed(2)} m; ${triangles} triangles in ${draws} draws.`);
if (beside < SHOW_CLEARANCE) wrong.push(`something stands ${beside.toFixed(2)} m from the cars' side, under ${SHOW_CLEARANCE} m`);
if (over < WINDOW_HEAD_Y - 5.6 - CART_ENVELOPE.above - 0.01) wrong.push(`something hangs ${over.toFixed(2)} m over her eye, lower than the windows' heads`);

// ---- 2. drawn when it can be seen
const camera = new PerspectiveCamera(60, 1, 0.1, 500);
const looks = (from: Vector3, to: Vector3): boolean => {
  camera.position.copy(from);
  camera.lookAt(to);
  camera.updateMatrixWorld(true);
  show.showFor(camera);
  return show.root.visible;
};
const middle = at(0, 6, 0);
const views: [string, Vector3, Vector3, boolean][] = [
  ['in the middle of it', at(1, 6.5, pass.zAt(1) + 2), at(5, 6, 0), true],
  ['in the hall under it', at(1, 1.5, 7.5), at(1, 6, 0), true],
  ['behind the north wall', at(0, 6, -20), middle, false],
  ['over the roof', at(0, 30, 0), at(0, 0, 0.1), false],
  ['high before the front door', at(1.5, 12, 24), at(1.5, 1, 9), false],
];
for (const { wall, minZ, maxZ } of CASTLE_WINDOWS) {
  const out = wall === 'east' ? 1 : -1;
  const z = (minZ + maxZ) / 2;
  for (const far of [3, 12, 40]) views.push([`${far} m in the air before the ${wall} window`, at(out * (CASTLE_INNER_X + far), 6, z), middle, true]);
}
for (const [where, from, to, want] of views) if (looks(from, to) !== want) wrong.push(`from ${where} it is ${want ? 'not ' : ''}drawn`);
said(`${views.length} views: drawn exactly where it should be, unless said below.`);

// ---- 3. out from everywhere
show.wallsAreGlass = true;
show.update(0, at(2, SHOW_TRENCH_Y, pass.zAt(2)));
if (!looks(at(0, 30, 40), middle)) wrong.push('she is in there, seen through walls of glass, and it is solid and not drawn');
show.update(0, at(2, 0, -14));
if (looks(at(0, 30, 40), middle)) wrong.push('she is behind the castle, and it stands between her and the camera');
show.wallsAreGlass = false;
const player = quietly(() => new RealPlayer(physics, at(40, 0, 0).x, at(40, 0, 0).z));
const local = new Vector3();
const where = (): Vector3 => worldToCastle(player.position, local);
const isOut = (): boolean => Math.abs(where().x) > CASTLE_INNER_X + 1.2;
const DT = 1 / 60;
/** Nose to tail, metres. */
const TRAIN_LONG = CART_BODY_LENGTH + TRAIN_SEAT_ALONG[0]! - TRAIN_SEAT_ALONG[2]!;
/** Walks towards castle-local `(x, z)` for up to `seconds`, hopping whenever she is held up. */
function walk(x: number, z: number, seconds: number, near = 0.35): boolean {
  let held = 0;
  const from = new Vector3();
  for (let t = 0; t < seconds; t += DT) {
    where();
    if (Math.hypot(local.x - x, local.z - z) < near) return true;
    const to = at(x, local.y, z);
    from.copy(player.position);
    player.step(DT, to.x - from.x, to.z - from.z, false, held > 8);
    held = player.position.distanceTo(from) < 0.02 ? held + 1 : 0;
    if (isOut()) return true;
  }
  return false;
}
/** Off the stage to the track by whichever way is open, along the trench, and out of a window. */
function getsOut(x: number, z: number): boolean {
  if (outFrom(x, z)) return true;
  // Held in by what stands round her: a way round it first, whichever way that is.
  for (let k = 0; k < 16; k += 1) {
    const turn = (k * Math.PI) / 8;
    stand(x, z);
    walk(x + Math.cos(turn) * 2.2, z + Math.sin(turn) * 2.2, 2.5);
    where();
    if (Math.hypot(local.x - x, local.z - z) > 1.2 && outFrom(local.x, local.z)) return true;
  }
  return false;
}
function outFrom(x: number, z: number): boolean {
  for (const end of [1, -1]) {
    for (const dx of [0, 1.4, -1.4, 2.8, -2.8]) {
      stand(x, z);
      const tx = Math.max(-9.5, Math.min(9.5, x + dx));
      const side = z < pass!.zAt(x) ? -1 : 1;
      const edge = pass!.zAt(tx) + side * (SHOW_STAGE_GAP + 0.1);
      if (Math.abs(z - pass!.zAt(x)) > SHOW_STAGE_GAP && dx !== 0) walk(tx, z, 2.5);
      if (!walk(tx, edge, 5) && !walk(tx, pass!.zAt(tx), 3)) continue;
      for (let ahead = tx + end * 1.5; Math.abs(ahead) < CASTLE_INNER_X; ahead += end * 1.5) walk(ahead, pass!.zAt(ahead), 2);
      walk(end * (CASTLE_INNER_X + 3), pass!.zAt(end * CASTLE_INNER_X), 4);
      if (isOut()) return true;
    }
  }
  return false;
}
function stand(x: number, z: number): void {
  const off = Math.abs(z - pass!.zAt(x));
  const y = off > SHOW_STAGE_GAP ? SHOW_STAGE_Y : Math.abs(x) > CASTLE_INNER_X - 1.5 ? WINDOW_SILL_Y : SHOW_TRENCH_Y;
  const foot = at(x, y + 0.05, z);
  player.put(foot);
  for (let i = 0; i < 20; i += 1) player.step(DT, 0, 0, false);
}
/** Her body is there, on its own feet and inside nothing (being put somewhere asks nobody). */
const fits = (x: number, z: number): boolean => {
  stand(x, z);
  where();
  const { x: px, y: py, z: pz } = player.position;
  if (!physics.standingSpot({ radius: PLAYER_RADIUS, height: KID_HEIGHT }, px, py, pz, 0, { people: false })) return false;
  const waist = at(local.x, local.y + 0.6, local.z);
  if (physics.shellRound(waist.x, waist.y, waist.z)) return false;
  where();
  return Math.hypot(local.x - x, local.z - z) < 0.3 && local.y > SHOW_TRENCH_Y - 0.3 && local.y < SHOW_STAGE_Y + 1.6;
};
let spots = 0;
let stuck = 0;
const every = Number(process.env['EVERY'] ?? 1.3);
for (let x = -CASTLE_INNER_X + 0.9; x < CASTLE_INNER_X - 0.8; x += every) {
  for (let z = -CASTLE_INNER_Z + 0.8; z < CASTLE_INNER_Z - 0.7; z += every) {
    if (!fits(x, z)) continue;
    spots += 1;
    if (!getsOut(x, z)) {
      stuck += 1;
      wrong.push(`she cannot get out from castle-local (${x.toFixed(1)}, ${z.toFixed(1)}); she ended at (${where().x.toFixed(1)}, ${local.y.toFixed(1)}, ${local.z.toFixed(1)})`);
    }
  }
}
said(`stood at ${spots} spots she fits, with no jetpack: out by a window from ${spots - stuck}.`);
if (spots * every * every < 200) wrong.push(`only ${spots} spots were tried: the floor is not where this looks for it`);

// ---- 4. a car comes through
interface Train { distance: number; speed: number; phase: string; dwell: number; seats: string[]; body: import('three').Group }
interface Ride {
  cars: Train[];
  headway: number;
  sinceDispatch: number;
  placeCar(car: Train): void;
  moveCar(car: Train, dt: number): void;
  stationCar(): Train | undefined;
  mayLeave(car: Train): boolean;
  dispatch(car: Train): void;
  gapAhead(car: Train): number;
  coastingSpeedAt(distance: number): number;
  freeSpeedAt(distance: number): number;
}
const ride = world.coaster as unknown as Ride;
const train = ride.cars[0]!;
const car = train.body;
const span = world.coaster.route.castleSpan!;
let through = 0;
let tries = 0;
const home = train.distance;
const inCar = new Vector3();
const inverse = new Matrix4();
for (const [x, z] of [[0, 0], [4, 0], [-4, 0.5], [-11, 0], [11, 0], [11, 0.4], [-11.2, -0.3], [11.6, 0]] as const) {
  tries += 1;
  stand(x, pass.zAt(x) + z);
  let worst = 0;
  for (let d = span.from - 6; d < span.to + 6; d += ride.coastingSpeedAt(d) * DT) {
    train.distance = d;
    ride.placeCar(train);
    car.updateMatrixWorld(true);
    show.update(0, player.position);
    player.step(DT, 0, 0, false);
    inCar.copy(player.position).applyMatrix4(inverse.copy(car.matrixWorld).invert());
    const deep = Math.min(CART_ENVELOPE.halfWidth + PLAYER_RADIUS - Math.abs(inCar.x), 1.675 + PLAYER_RADIUS - Math.abs(inCar.z), inCar.y + KID_HEIGHT + CART_ENVELOPE.below, CART_ENVELOPE.above - inCar.y);
    worst = Math.max(worst, deep);
  }
  where();
  said(`  a car while she stood at (${x}, ${z} off the track): in it by ${worst.toFixed(2)} m at most; afterwards at (${local.x.toFixed(1)}, ${local.y.toFixed(1)}, ${local.z.toFixed(1)}).`);
  if (worst > 0.35) {
    through += 1;
    wrong.push(`a car went ${worst.toFixed(2)} m into her where she stood at (${x}, ${z} off the track)`);
  }
}
train.distance = home;
ride.placeCar(train);
said(`${tries - through} of ${tries} times a car put her aside rather than going through her.`);

// ---- 5. slow and steady through it
{
  const route = world.coaster.route;
  const long = span.to - span.from;
  /** Metres from the hall along the track, 0 in it. */
  const off = (d: number): number => {
    const into = route.wrap(d - span.from);
    return into <= long ? 0 : Math.min(into - long, route.length - into);
  };
  for (let d = 0; d < route.length; d += 0.5) {
    const free = ride.freeSpeedAt(d);
    const speed = ride.coastingSpeedAt(d);
    if (off(d) === 0 && Math.abs(speed - HALL_SPEED) > 1e-6) wrong.push(`${d} m along, in the castle, a car does ${speed.toFixed(2)} m/s and not ${HALL_SPEED}`);
    if (off(d) >= HALL_EASE && Math.abs(speed - free) > 1e-6) wrong.push(`${d} m along, ${off(d).toFixed(0)} m from the castle, a car does ${speed.toFixed(2)} m/s and not its own ${free.toFixed(2)}`);
  }
  const headway = ride.headway;
  /** Runs the four trains for `seconds`; `held` keeps the one in the station there (her, choosing). */
  const run = (what: string, seconds: number, leaveEvery: number, held: (t: number) => boolean): void => {
    ride.headway = leaveEvery;
    let nearest = Infinity;
    let hardest = 0;
    let jerk = 0;
    let laps = 0;
    let inHall = 0;
    let since: number | null = null;
    let through = 0;
    const was = ride.cars.map(() => ({ speed: NaN, push: NaN }));
    for (let t = 0; t < seconds; t += DT) {
      ride.sinceDispatch += DT;
      ride.cars.forEach((one, i) => {
        const before = off(one.distance);
        ride.moveCar(one, DT);
        nearest = Math.min(nearest, ride.gapAhead(one));
        const now = off(one.distance);
        // Whole passes only: from its way in to its way out.
        if (i === 0 && before > 0 && now === 0) since = t;
        if (i === 0 && before === 0 && now > 0 && since !== null) {
          inHall += t - since;
          through += 1;
        }
        const last = was[i]!;
        const push = (one.speed - last.speed) / DT;
        // From where it starts to slow to where it is its own again.
        if (now < HALL_EASE && one.phase === 'coasting') {
          if (Number.isFinite(push)) hardest = Math.max(hardest, Math.abs(push));
          if (Number.isFinite(push) && Number.isFinite(last.push)) jerk = Math.max(jerk, Math.abs(push - last.push));
          was[i] = { speed: one.speed, push };
        } else was[i] = { speed: NaN, push: NaN };
      });
      const waiting = ride.stationCar();
      if (!waiting) continue;
      waiting.dwell += DT;
      waiting.seats.fill('empty');
      if (!held(t) && ride.mayLeave(waiting)) {
        ride.dispatch(waiting);
        laps += 1;
      }
    }
    said(`  ${what}: ${laps} departures, never nearer than ${nearest.toFixed(1)} m front to front (a train is ${TRAIN_LONG.toFixed(1)} m); hardest push ${hardest.toFixed(2)} m/s2, changing by ${jerk.toFixed(2)} at most in a frame; ${(inHall / Math.max(1, through)).toFixed(1)} s in the hall.`);
    if (laps < 12 || through < 2) wrong.push(`${what}: only ${laps} departures and ${through} passes, so this run shows nothing`);
    if (nearest < TRAIN_LONG + 1) wrong.push(`${what}: two trains came within ${nearest.toFixed(1)} m front to front, and one is ${TRAIN_LONG.toFixed(1)} m long`);
    if (hardest > 3) wrong.push(`${what}: a car is pushed at ${hardest.toFixed(1)} m/s2 by the castle`);
    if (jerk > 0.2) wrong.push(`${what}: a car's push jumps by ${jerk.toFixed(1)} m/s2 in one frame by the castle`);
  };
  run('on the timetable', 420, headway, () => false);
  run('each away as soon as the track ahead is clear', 420, 0, () => false);
  run('one held in the station half a minute in every two', 600, 0, (t) => t % 120 < 30);
  ride.headway = headway;
}

if (wrong.length > 0) {
  console.error('check:castle-show: FAILED');
  for (const line of wrong) console.error(`  - ${line}`);
  process.exitCode = 1;
}
