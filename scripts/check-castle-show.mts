/**
 * **What is on show in the castle, round the Skyride's track** (`src/world/building/castleShow/`).
 *
 * On the park as built:
 *
 * 1. nothing on show comes nearer the cars' sweep than `SHOW_CLEARANCE`, and
 *    nothing hangs lower over the track than the windows' own heads;
 * 2. with its doors shut it is drawn from nowhere outside, the front door
 *    included; with one open, by that one and from no other way;
 * 3. **she can always get out**: put anywhere in there her body fits, with no
 *    jetpack, the real player walks, hops and steps to a window and out of it
 *    onto the ground;
 * 4. a car coming through while she stands in its way moves her aside: it
 *    never passes through her, and she can walk on afterwards.
 * 5. every train pauses at every knight in turn, eases into it, on and out of it
 *    with no jerk, is at its own speed everywhere else, has the hall to itself,
 *    waits its turn clear of the doors and never for long, and never comes near
 *    another, however they leave the station;
 * 6. **its doors** (`CastleDoors.ts`) stand wide before a train's nose is near,
 *    keep clear of every car of every train at any frame rate and when the clock
 *    jumps, shut again behind it, and touch nothing else in the park;
 *    and **no leaf goes through the track**, the beam or a car, drawn triangle by drawn
 *    triangle, at any moment of its swing; shut, there is no daylight; and each is solid where it hangs from the start;
 * 7. they are wide for her before she is there, however fast she flies, never
 *    touch her while they move, never shut on her, and let her out again.
 * 8. **the knights are lit, and wave, one at a time**, in order: each as a train
 *    stands at him, hers or not, and as she comes up to him by herself, either way
 *    along; nothing else is nearly as bright, and nothing flickers.
 * 9. **the lit knight has a shadow** in his lamp's light, on the floor or the wall, that waves as
 *    he does, and nobody in the dark has one; on the ride, **every knight is in the picture while he is lit**, on an
 *    upright phone and on a wide screen; her view turns gently to have it so, and back.
 *
 * MUTATE=trains (deaf to trains) | her (deaf to her) | drawn (always drawn) | open (never shut) | late (drawn a moment after they open)
 * | lamps (every knight lit at once) | waves (all of them wave, always) | onward (no pauses) | crowd (deaf to the train before) | glance (her view never turns)
 * | slab (no slot in the doors for the track) | shadow (nobody has one) | stiff (its arm keeps still):
 * each must go red.
 */
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { RealPlayer } from './realPlayer.mts';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../src/core/constants.ts';
import { fitCameraToViewport } from '../src/core/RideCamera.ts';
import { CART_BODY_LENGTH, CART_ENVELOPE, CART_EYE_HEIGHT, CART_SEAT_HEIGHT } from '../src/world/coaster/cart.ts';
import { CASTLE_WINDOWS, WINDOW_HEAD_Y, WINDOW_SILL_Y } from '../src/world/coaster/castleWindows.ts';
import { CASTLE_INNER_X, CASTLE_INNER_Z, CASTLE_OUTER_X } from '../src/world/building/cruiserWindow.ts';
import { hallLight } from '../src/core/hallLightShader.ts';
import { SHOW_STAGE_Y, SHOW_TRENCH_Y } from '../src/world/building/castleShow/CastleShow.ts';
import { SHOW_CLEARANCE, SHOW_STAGE_GAP } from '../src/world/building/castleShow/frontRow.ts';
import { TRAIN_SEAT_ALONG, WINDOW_ROOM } from '../src/world/coaster/Coaster.ts';
import { AWAY, EASE, PAUSE_SECONDS, type HallRun } from '../src/world/coaster/hallRun.ts';
import type { CastleDoors, Flier } from '../src/world/building/castleShow/CastleDoors.ts';
import { wholeThing } from '../src/world/building/castleShow/props.ts';
import { RAIL_GAUGE, RAIL_RADIUS } from '../src/world/coaster/cruiserDimensions.ts';
import { drawnOnSphere, railFrameAt } from '../src/world/rail/sweptRail.ts';
import { castlePass } from '../src/world/building/castleShow/pass.ts';
import { castleToWorld, worldToCastle } from '../src/world/building/layout.ts';

const { world } = quietly(() => buildHeadlessPark());
const show = world.castleShow;
const pass = castlePass(world.coaster.route);
const doors = show.doors;
interface Doors {
  doorways: { opening: { trackAt: number; wall: string; minZ: number; maxZ: number }; open: number; sweep: number; leaves: { frame: import('three').Object3D; stretch: Matrix4 }[] }[];
  forTrains(): number;
  forHer(): boolean;
}
const inside = doors as unknown as Doors;
const mutate = process.env['MUTATE'] ?? '';
if (mutate === 'trains') inside.forTrains = () => 0;
if (mutate === 'her') inside.forHer = () => false;
if (mutate === 'open') inside.forHer = () => true;
if (mutate === 'drawn') Object.defineProperty(doors, 'shut', { get: () => false }), (doors.openness = () => 1);
if (mutate === 'late') doors.openness = (i) => Math.max(0, inside.doorways[i]!.open - 0.05);
const wrong: string[] = [];
const said = (line: string): void => console.log(`check:castle-show: ${line}`);
if (!pass) {
  said('this park has no pass through the castle, so there is nothing on show and nothing to check.');
  process.exit(0);
}
const physics = world.physics;
physics.flush();
// Before any step of the engine's: every leaf is solid where it hangs, or the park is asked with holes in the castle.
physics.world.forEachCollider((collider) => {
  const mover = physics.moverOf(collider);
  if (!mover || physics.infoOf(collider)?.what !== 'castle door') return;
  const off = new Vector3().copy(mover.body.translation()).distanceTo(new Vector3().setFromMatrixPosition(mover.object.matrixWorld));
  if (off > 0.01) wrong.push(`a castle door is made solid ${off.toFixed(2)} m from where it hangs`);
});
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
  // The lamps' beams are light in the air: the cars go through them, as they are meant to.
  const light = mesh.name === 'castle-show:beams';
  const position = mesh.geometry.getAttribute('position');
  const count = mesh.isInstancedMesh ? mesh.count : 1;
  triangles += ((mesh.geometry.getIndex()?.count ?? position.count) / 3) * count;
  const matrix = mesh.matrixWorld.clone();
  for (let k = 0; k < count; k += 1) {
    if (mesh.isInstancedMesh) mesh.getMatrixAt(k, matrix), matrix.premultiply(mesh.matrixWorld);
    for (let i = 0; i < position.count; i += 1) {
      if (light) break;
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
  ['before the front door', at(1.5, 1.6, 16), at(1.5, 3, 0), false],
  ['behind the north wall', at(0, 6, -20), middle, false],
  ['over the roof', at(0, 30, 0), at(0, 0, 0.1), false],
  ['high before the front door', at(1.5, 12, 24), at(1.5, 1, 9), false],
];
show.update(10, at(60, 0, 0), null);
if (!doors.shut) wrong.push('with nobody and no train about, its doors are not shut');
for (const which of [-1, ...CASTLE_WINDOWS.keys()]) {
  inside.doorways.forEach((doorway, i) => (doorway.open = i === which ? 0.01 : 0));
  const through: typeof views = [];
  CASTLE_WINDOWS.forEach(({ wall, minZ, maxZ }, i) => {
    const out = wall === 'east' ? 1 : -1;
    const z = (minZ + maxZ) / 2;
    for (const far of [0.6, 3, 12, 40]) through.push([`${far} m in the air before the ${wall} doors`, at(out * (CASTLE_OUTER_X + far), 6, z), middle, i === which]);
  });
  for (const [where, from, to, want] of [...views, ...through]) if (looks(from, to) !== want) wrong.push(`with ${which < 0 ? 'every door shut' : `the ${CASTLE_WINDOWS[which]!.wall} doors ajar`}, from ${where} it is ${want ? 'not ' : ''}drawn`);
}
inside.doorways.forEach((doorway) => (doorway.open = 0));
said(`${views.length} views: drawn exactly where it should be, unless said below.`);

// ---- 3. out from everywhere
show.wallsAreGlass = true;
show.update(0, at(2, SHOW_TRENCH_Y, pass.zAt(2)), null);
if (!looks(at(0, 30, 40), middle)) wrong.push('she is in there, seen through walls of glass, and it is solid and not drawn');
show.update(0, at(2, 0, -14), null);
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
    player.push(DT, to.x - from.x, to.z - from.z, false, held > 8);
    // Its doors as they really are: shut, unless they open for her.
    show.update(DT, player.position, null);
    physics.step(DT);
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
interface Train { distance: number; speed: number; phase: string; dwell: number; hall: unknown; wait: unknown; seats: string[]; body: import('three').Group }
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
  trainStop(): number;
  ownSpeedAt(distance: number): number;
  readonly hall: HallRun;
  freeSpeedAt(distance: number): number;
}
const ride = world.coaster as unknown as Ride;
const train = ride.cars[0]!;
const car = train.body;
const span = world.coaster.route.castleSpan!;
/** The others out of its way, behind the station. */
function parkOthers(): void {
  ride.cars.forEach((one, i) => {
    if (i > 0) (one.distance = world.coaster.route.wrap(home - i * 12)), (one.hall = one.wait = null), ride.placeCar(one), one.body.parent!.updateMatrixWorld(true);
  });
}
/** Sends the first train through the hall by the ride's own plan, from `before` metres short of it to `after` past, a frame at a time. */
function goThrough(before: number, after: number, dt: number, each: (t: number) => void): void {
  const route = world.coaster.route;
  parkOthers();
  train.distance = route.wrap(span.from - before);
  train.speed = ride.ownSpeedAt(train.distance);
  train.phase = 'coasting';
  train.hall = train.wait = null;
  for (let t = 0; t < 120 && (route.wrap(train.distance - span.to) > route.length / 2 || route.wrap(train.distance - span.to) < after); t += dt) {
    ride.moveCar(train, dt);
    ride.placeCar(train);
    car.updateMatrixWorld(true);
    each(t);
  }
  train.hall = train.wait = null;
  train.phase = 'station';
}
let through = 0;
let tries = 0;
const home = train.distance;
const inCar = new Vector3();
const inverse = new Matrix4();
for (const [x, z] of [[0, 0], [4, 0], [-4, 0.5], [-11, 0], [11, 0], [11, 0.4], [-11.2, -0.3], [11.6, 0]] as const) {
  tries += 1;
  stand(x, pass.zAt(x) + z);
  let worst = 0;
  goThrough(24, 6, DT, () => {
    player.push(DT, 0, 0, false);
    show.update(DT, player.position, null);
    physics.step(DT);
    inCar.copy(player.position).applyMatrix4(inverse.copy(car.matrixWorld).invert());
    const deep = Math.min(CART_ENVELOPE.halfWidth + PLAYER_RADIUS - Math.abs(inCar.x), 1.675 + PLAYER_RADIUS - Math.abs(inCar.z), inCar.y + KID_HEIGHT + CART_ENVELOPE.below, CART_ENVELOPE.above - inCar.y);
    worst = Math.max(worst, deep);
  });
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

// ---- 5. a pause at each knight in turn, and no train nearer another than it should be
{
  const route = world.coaster.route;
  const long = span.to - span.from;
  /** Metres from the hall along the track, 0 in it. */
  const off = (d: number): number => {
    const into = route.wrap(d - span.from);
    return into <= long ? 0 : Math.min(into - long, route.length - into);
  };
  const stops = world.coaster.knightStops;
  if (stops.length !== 6) wrong.push(`${stops.length} pauses for 6 knights`);
  if (mutate === 'crowd') (ride.hall as unknown as { waitsAt(): null }).waitsAt = () => null;
  if (mutate === 'onward') {
    const own = ride.hall.step.bind(ride.hall);
    (ride.hall as { step: unknown }).step = (one: Train, all: Train[], dt: number) => (own(one as never, all as never, dt), (one.speed = 3), 3 * dt);
  }
  // Alone, at any rate of frames, with the clock standing still for a while: at every knight in order, as long at each.
  for (const [what, dt, still] of [['at 60 frames a second', DT, 0], ['at 7', 1 / 7, 0], ['paused for a while at the third knight', DT, 5]] as const) {
    const stood: { stop: number; seconds: number }[] = [];
    let inThere = 0;
    let all = 0;
    let stopped = still;
    goThrough(EASE + 8, AWAY + 2, dt, () => {
      if (off(train.distance) === 0) inThere += dt;
      if (off(train.distance) < EASE) all += dt;
      const at = stops.findIndex((one) => Math.abs(one.at - train.distance) < 0.02);
      if (at < 0) return;
      if (stood.at(-1)?.stop !== at) stood.push({ stop: at, seconds: 0 });
      stood.at(-1)!.seconds += dt;
      if (at === 2 && stopped > 0) for (const was = train.distance; stopped > 0; stopped -= DT) {
        ride.moveCar(train, 0);
        if (train.distance !== was) wrong.push('a train goes on while the clock stands still');
      }
    });
    said(`  alone, ${what}: ${inThere.toFixed(1)} s in the hall, ${all.toFixed(1)} s from slowing down to its own speed again; stood ${stood.map(({ stop, seconds }) => `${seconds.toFixed(1)} s at knight ${stop + 1}`).join(', ')}.`);
    if (stood.map(({ stop }) => stop).join() !== '0,1,2,3,4,5') wrong.push(`${what}: it pauses at knights ${stood.map(({ stop }) => stop + 1).join(', ') || 'none'}, not at all six in order`);
    if (stood.some(({ seconds }) => seconds < PAUSE_SECONDS - 0.2 || seconds > PAUSE_SECONDS + 0.8 + dt)) wrong.push(`${what}: it does not stand about ${PAUSE_SECONDS} s at each`);
  }
  for (let d = 0; d < route.length; d += 0.5) {
    if (off(d) < EASE + 26 || route.wrap(ride.trainStop() - d) < 25) continue;
    const alone = { distance: d, speed: ride.ownSpeedAt(d), wait: null, hall: null };
    if (ride.hall.step(alone, [alone], DT) !== null) wrong.push(`${d} m along, ${off(d).toFixed(0)} m from the castle, a car does not go at its own speed`);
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
    let both = 0;
    let blocked = 0;
    let longest = 0;
    const still = ride.cars.map(() => 0);
    const was = ride.cars.map(() => ({ speed: NaN, push: NaN }));
    for (let t = 0; t < seconds; t += DT) {
      ride.sinceDispatch += DT;
      const inIt = ride.cars.filter(({ distance }) => off(distance) === 0 && route.wrap(distance - span.from) <= route.wrap(stops.at(-1)!.at - span.from));
      if (inIt.length > 1) both += 1;
      ride.cars.forEach((one, i) => {
        // Standing still, no part of a train is in a doorway but by one of the knights' pauses.
        if (one.speed < 0.05 && one.phase === 'coasting' && !stops.some(({ at }) => Math.abs(at - one.distance) < 0.1)) {
          for (const { trackAt } of CASTLE_WINDOWS) {
            const past = route.wrap(one.distance + CART_BODY_LENGTH / 2 + 0.5 - trackAt);
            if (past < TRAIN_LONG + 1) blocked += 1;
          }
          still[i]! += DT;
        } else still[i] = 0;
        longest = Math.max(longest, still[i]!);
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
        if (one.phase === 'coasting' && off(one.distance) < EASE + 26 && (one.hall || one.speed < ride.ownSpeedAt(one.distance) * 0.98)) {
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
    said(`  ${what}: ${laps} departures, never nearer than ${nearest.toFixed(1)} m front to front (a train is ${TRAIN_LONG.toFixed(1)} m); hardest push ${hardest.toFixed(2)} m/s2, changing by ${jerk.toFixed(2)} at most in a frame; ${(inHall / Math.max(1, through)).toFixed(1)} s in the hall; none stood waiting longer than ${longest.toFixed(1)} s.`);
    if (both > 0) wrong.push(`${what}: two trains among the knights at once, for ${both} frames`);
    if (blocked > 0) wrong.push(`${what}: a train stands waiting in a doorway of the castle, for ${blocked} frames`);
    if (longest > 75) wrong.push(`${what}: a train waits ${longest.toFixed(0)} s on the track`);
    if (laps < 9 || through < 2) wrong.push(`${what}: only ${laps} departures and ${through} passes, so this run shows nothing`);
    if (nearest < TRAIN_LONG + 1) wrong.push(`${what}: two trains came within ${nearest.toFixed(1)} m front to front, and one is ${TRAIN_LONG.toFixed(1)} m long`);
    if (hardest > 3) wrong.push(`${what}: a car is pushed at ${hardest.toFixed(1)} m/s2 by the castle`);
    if (jerk > 0.5) wrong.push(`${what}: a car's push jumps by ${jerk.toFixed(1)} m/s2 in one frame by the castle`);
  };
  run('on the timetable', 600, headway, () => false);
  run('each away as soon as the track ahead is clear', 600, 0, () => false);
  run('one held in the station half a minute in every two', 600, 0, (t) => t % 120 < 30);
  ride.headway = headway;
}

// ---- 6. its doors and the trains
/** How far `point` (world) is from a leaf as drawn, metres: 0 in it. */
/** A leaf before it is stretched to its hole. */
const model = wholeThing('door');
model.computeBoundingBox();
const leafBox = model.boundingBox!;
if (mutate === 'slab') for (const { leaves } of inside.doorways) for (const { frame, stretch } of leaves) (frame.children[0] as import('three').Mesh).geometry = model.clone().applyMatrix4(stretch);
const _q = new Vector3();
const _m = new Matrix4();
const _s = new Vector3();
function fromLeaf(leaf: Doors['doorways'][number]['leaves'][number], point: Vector3): number {
  _q.copy(point).applyMatrix4(_m.copy(leaf.frame.matrixWorld).invert());
  _s.setFromMatrixScale(leaf.stretch);
  const off = (v: number, low: number, high: number): number => Math.max(0, low - v, v - high);
  return Math.hypot(off(_q.x, leafBox.min.x * _s.x, leafBox.max.x * _s.x), off(_q.y, leafBox.min.y * _s.y, leafBox.max.y * _s.y), off(_q.z, leafBox.min.z, leafBox.max.z)); // flat-ok: the door leaf's own frame
}
/** The nearest any leaf's surface comes to the box any car sweeps, metres; under 0, in it. */
function nearestCar(): number {
  let nearest = Infinity;
  const bodies = world.coaster.trainCars();
  for (const body of bodies) {
    body.updateWorldMatrix(true, false);
    const mid = worldToCastle(_q.setFromMatrixPosition(body.matrixWorld), _q);
    if (Math.abs(mid.x) > CASTLE_OUTER_X + 8 || mid.y > 12 || Math.abs(mid.z) > 14) continue; // flat-ok: castle-local, the frame the hall and the pass are laid out in
    const toCar = new Matrix4().copy(body.matrixWorld).invert();
    for (const { leaves } of inside.doorways) {
      for (const leaf of leaves) {
        const toHere = new Matrix4().multiplyMatrices(toCar, leaf.frame.matrixWorld).multiply(leaf.stretch);
        for (let u = 0; u <= 10; u += 1) for (let v = 0; v <= 14; v += 1) for (const z of [leafBox.min.z, leafBox.max.z]) {
          p.set(leafBox.min.x + ((leafBox.max.x - leafBox.min.x) * u) / 10, (leafBox.max.y * v) / 14, z).applyMatrix4(toHere); // flat-ok: the door leaf's own frame
          const x = Math.abs(p.x) - CART_ENVELOPE.halfWidth;
          const y = Math.max(-CART_ENVELOPE.below - p.y, p.y - CART_ENVELOPE.above);
          const along = Math.abs(p.z) - CART_BODY_LENGTH / 2;
          const deep = Math.max(x, y, along);
          nearest = Math.min(nearest, deep <= 0 ? deep : Math.hypot(Math.max(0, x), Math.max(0, y), Math.max(0, along)));
        }
      }
    }
  }
  return nearest;
}
const farOff = at(60, 0, 0);
{
  const route = world.coaster.route;
  show.wallsAreGlass = false;
  const headway = ride.headway;
  /** The four trains for `seconds`, `dt` a frame; every `skip`th frame the clock jumps by up to four seconds, or stands still. */
  const run = (what: string, seconds: number, dt: number, leaveEvery: number, skip = 0): void => {
    ride.headway = leaveEvery;
    let nearest = Infinity;
    let noseAt = 1;
    let passes = 0;
    const shutFor = inside.doorways.map(() => 0);
    let lateShut = 0;
    let unseen = 0;
    const was = inside.doorways.map(() => 0);
    let frame = 0;
    for (let t = 0; t < seconds; ) {
      frame += 1;
      const jump = skip > 0 && frame % skip === 0 ? 1 + (frame % 4) : 1;
      const still = skip > 0 && frame % (skip * 3) === 1;
      const step = still ? 0 : dt;
      for (let k = 0; k < (jump > 1 ? Math.round(jump / dt) : 1); k += 1) {
        ride.sinceDispatch += step;
        for (const one of ride.cars) ride.moveCar(one, step);
        t += dt;
      }
      const waiting = ride.stationCar();
      if (waiting) {
        waiting.dwell += step * jump;
        waiting.seats.fill('empty');
        if (ride.mayLeave(waiting)) ride.dispatch(waiting);
      }
      for (const one of ride.cars) ride.placeCar(one);
      show.update(step, farOff, null);
      nearest = Math.min(nearest, nearestCar());
      const alongs = world.coaster.carsAlong();
      inside.doorways.forEach(({ opening, open }, i) => {
        // Every train's nose is its front car's.
        let close = false;
        for (const d of alongs) {
          let ahead = route.wrap(opening.trackAt - d);
          if (ahead > route.length / 2) ahead -= route.length;
          if (ahead > -CART_BODY_LENGTH / 2 - 2.5 && ahead < CART_BODY_LENGTH / 2 + 3) noseAt = Math.min(noseAt, open);
          if (Math.abs(ahead) < 16) close = true;
        }
        if (was[i] === 0 && open > 0) {
          passes += 1;
          // The very first picture with a gap in it has the room behind it.
          const { wall, minZ, maxZ } = opening;
          if (!looks(at((wall === 'east' ? 1 : -1) * (CASTLE_OUTER_X + 7), 6, (minZ + maxZ) / 2 + 1), middle)) unseen += 1;
        }
        was[i] = open;
        shutFor[i] = close || open === 0 ? 0 : shutFor[i]! + step;
        lateShut = Math.max(lateShut, shutFor[i]!);
      });
    }
    said(`  doors, ${what}: opened ${passes} times; a leaf never nearer than ${nearest.toFixed(2)} m to a car, ${(noseAt * 100).toFixed(0)}% open at least with a train within 3 m; shut at most ${lateShut.toFixed(1)} s after it is 16 m gone.`);
    if (passes < 6) wrong.push(`doors, ${what}: opened only ${passes} times, so this run shows nothing`);
    if (nearest < 0.25) wrong.push(`doors, ${what}: a leaf comes within ${nearest.toFixed(2)} m of a car`);
    if (noseAt < 1) wrong.push(`doors, ${what}: only ${(noseAt * 100).toFixed(0)}% open with a train in the doorway or within 3 m of it`);
    if (lateShut > 3) wrong.push(`doors, ${what}: still open ${lateShut.toFixed(1)} s after the last train was gone`);
    if (unseen > 0) wrong.push(`doors, ${what}: ${unseen} times a gap showed with nothing drawn behind it`);
  };
  run('60 frames a second', 260, 1 / 60, headway);
  run('12 frames a second, trains as close as they come', 260, 1 / 12, 0);
  run('with the clock jumping and standing still', 500, 1 / 30, 0, 37);
  ride.headway = headway;
  // What else is in the way of a leaf as it swings: nothing may be, on any park.
  ride.cars.forEach((one, i) => {
    one.distance = route.wrap(home - i * 12);
    ride.placeCar(one);
  });
  show.update(0, farOff, null);
  const hits = new Map<string, number>();
  for (let k = 0; k <= 20; k += 1) {
    inside.doorways.forEach((doorway) => (doorway.open = k / 20));
    (doors as unknown as { pose(): void }).pose();
    physics.step(0);
    for (const { leaves } of inside.doorways) for (const { frame, stretch } of leaves) {
      const size = new Vector3().subVectors(leafBox.max, leafBox.min).applyMatrix4(stretch).multiplyScalar(0.5);
      const mid = new Vector3().addVectors(leafBox.max, leafBox.min).multiplyScalar(0.5).applyMatrix4(stretch).applyMatrix4(frame.matrixWorld);
      const q = frame.getWorldQuaternion(new (frame.quaternion.constructor as new () => typeof frame.quaternion)());
      physics.world.intersectionsWithShape(mid, q, new physics.R.Cuboid(size.x - 0.004, size.y - 0.004, size.z - 0.004), (collider) => {
        const what = physics.infoOf(collider)?.what ?? 'something';
        if (what !== 'castle door') hits.set(what, Math.max(hits.get(what) ?? 0, k / 20));
        return true;
      });
    }
  }
  inside.doorways.forEach((doorway) => (doorway.open = 0));
  (doors as unknown as { pose(): void }).pose();
  physics.step(0);
  for (const [what, open] of hits) wrong.push(`a leaf swings into ${what} (${(open * 100).toFixed(0)}% open at the most)`);
}

// ---- 6b. its doors and the track they go round, as drawn (the track is solid to nobody, so the engine has nothing to say of it)
type Triangle = readonly [Vector3, Vector3, Vector3];
/** What is drawn of `mesh` (one of its copies, if `instance`), in the world, near `mid`. */
function drawnNear(mesh: import('three').Mesh, mid: Vector3, reach: number, instance?: number): Triangle[] {
  mesh.updateWorldMatrix(true, false);
  const placed = mesh.matrixWorld.clone();
  if (instance !== undefined) {
    const own = new Matrix4();
    (mesh as import('three').InstancedMesh).getMatrixAt(instance, own);
    placed.multiply(own);
  }
  const { index } = mesh.geometry;
  const position = mesh.geometry.getAttribute('position');
  const { start, count } = mesh.geometry.drawRange;
  const all = index?.count ?? position.count;
  const found: Triangle[] = [];
  for (let i = start; i + 2 < Math.min(all, start + count); i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(placed)) as [Vector3, Vector3, Vector3];
    const [low, high] = [a.clone().min(b).min(c), a.clone().max(b).max(c)];
    if (new Vector3().copy(mid).clamp(low, high).distanceTo(mid) < reach) found.push([a, b, c]);
  }
  return found;
}
/** Whether any edge of one goes through the other, either way about. */
function meet(ones: readonly Triangle[], others: readonly Triangle[]): boolean {
  const box = (triangle: Triangle) => ({ triangle, low: triangle[0].clone().min(triangle[1]).min(triangle[2]), high: triangle[0].clone().max(triangle[1]).max(triangle[2]) });
  const e1 = new Vector3(), e2 = new Vector3(), way = new Vector3(), h = new Vector3(), s = new Vector3(), k = new Vector3();
  const through = (edges: Triangle, [a, b, c]: Triangle): boolean => [0, 1, 2].some((i) => {
    const from = edges[i]!;
    way.subVectors(edges[(i + 1) % 3]!, from);
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    const det = e1.dot(h.crossVectors(way, e2));
    if (Math.abs(det) < 1e-12) return false;
    const u = s.subVectors(from, a).dot(h) / det;
    const v = way.dot(k.crossVectors(s, e1)) / det;
    const t = e2.dot(k) / det;
    return u >= 0 && v >= 0 && u + v <= 1 && t >= 0 && t <= 1;
  });
  const near = others.map(box);
  return ones.map(box).some((one) => near.some((other) =>
    one.low.x <= other.high.x && one.high.x >= other.low.x && one.low.y <= other.high.y && one.high.y >= other.low.y && one.low.z <= other.high.z && one.high.z >= other.low.z &&
    (through(one.triangle, other.triangle) || through(other.triangle, one.triangle))));
}
{
  const REACH = 5;
  const bodies = world.coaster.trainCars();
  const meshes: import('three').Mesh[] = [];
  const track = (thing: import('three').Object3D): void => {
    if (bodies.includes(thing as never) || thing.name.startsWith('skyCruiser-cart')) return;
    if ((thing as import('three').Mesh).isMesh && thing.name !== 'castle-doors:beam') meshes.push(thing as import('three').Mesh);
    thing.children.forEach(track);
  };
  track(world.coaster.group);
  const stand = (open: number): void => {
    inside.doorways.forEach((doorway) => (doorway.open = open));
    (doors as unknown as { pose(): void }).pose();
  };
  inside.doorways.forEach(({ opening, leaves }) => {
    const out = opening.wall === 'east' ? 1 : -1;
    const mid = at(out * CASTLE_OUTER_X, (WINDOW_SILL_Y + WINDOW_HEAD_Y) / 2, (opening.minZ + opening.maxZ) / 2);
    const rails = meshes.flatMap((mesh) => {
      const copies = (mesh as import('three').InstancedMesh).isInstancedMesh ? (mesh as import('three').InstancedMesh).count : 0;
      return copies ? Array.from({ length: copies }, (_, i) => drawnNear(mesh, mid, REACH, i)).flat() : drawnNear(mesh, mid, REACH);
    });
    const beam = doors.beams.flatMap((one) => drawnNear(one, mid, REACH));
    const own = (): Triangle[][] => leaves.map(({ frame }) => drawnNear(frame.children[0] as import('three').Mesh, mid, REACH * 2));
    let inTrack = 0;
    let inBeam = 0;
    const STEPS = 48;
    for (let k = 0; k <= STEPS; k += 1) {
      stand(k / STEPS);
      for (const leaf of own()) {
        if (meet(leaf, rails)) inTrack += 1;
        if (meet(leaf, beam)) inBeam += 1;
      }
    }
    // A train coming through, as its doors stand for it: every part of it that is drawn.
    let inTrain = 0;
    let looked = 0;
    for (let off = -13; off <= 13; off += 0.25) {
      train.distance = world.coaster.route.wrap(opening.trackAt + off);
      ride.placeCar(train);
      stand(0);
      show.update(0, farOff, null);
      const drawn: Triangle[] = [];
      for (const body of bodies) body.traverse((part) => {
        if ((part as import('three').Mesh).isMesh) drawn.push(...drawnNear(part as import('three').Mesh, mid, 3.2));
      });
      if (drawn.length === 0) continue;
      looked += 1;
      if (meet(own().flat(), drawn) || meet(beam, drawn)) inTrain += 1;
    }
    train.distance = home;
    ride.placeCar(train);
    // Shut: what shows through, square on, a centimetre at a time.
    stand(0);
    const CELL = 0.01;
    const wide = Math.round((opening.maxZ - opening.minZ) / CELL);
    const tall = Math.round((WINDOW_HEAD_Y - WINDOW_SILL_Y) / CELL);
    const covered = new Uint8Array(wide * tall);
    for (const triangle of [...own().flat(), ...beam, ...rails]) {
      const [a, b, c] = triangle.map((corner) => worldToCastle(corner, new Vector3())) as [Vector3, Vector3, Vector3];
      // What is in the hole or in front of it: a rail's triangles are long, and go on past it both ways.
      if (Math.max(a.x * out, b.x * out, c.x * out) < CASTLE_INNER_X || Math.min(a.x * out, b.x * out, c.x * out) > CASTLE_OUTER_X + 0.24) continue;
      // flat-ok: castle-local, square on to the doorway
      const area = (b.z - a.z) * (c.y - a.y) - (c.z - a.z) * (b.y - a.y);
      if (Math.abs(area) < 1e-9) continue;
      const cell = (value: number, from: number): number => (value - from) / CELL - 0.5;
      for (let i = Math.max(0, Math.ceil(cell(Math.min(a.z, b.z, c.z), opening.minZ))); i < wide && i <= cell(Math.max(a.z, b.z, c.z), opening.minZ); i += 1) {
        for (let j = Math.max(0, Math.ceil(cell(Math.min(a.y, b.y, c.y), WINDOW_SILL_Y))); j < tall && j <= cell(Math.max(a.y, b.y, c.y), WINDOW_SILL_Y); j += 1) {
          const [z, y] = [opening.minZ + (i + 0.5) * CELL, WINDOW_SILL_Y + (j + 0.5) * CELL];
          // flat-ok: castle-local, square on to the doorway
          const u = ((z - a.z) * (c.y - a.y) - (c.z - a.z) * (y - a.y)) / area;
          // flat-ok: castle-local, square on to the doorway
          const v = ((b.z - a.z) * (y - a.y) - (z - a.z) * (b.y - a.y)) / area;
          if (u >= 0 && v >= 0 && u + v <= 1) covered[i * tall + j] = 1;
        }
      }
    }
    // Looked at end on, a rail is only the ring round its middle: it is as good as solid.
    const drawnTrack = drawnOnSphere(world.coaster.route);
    const frame = { position: new Vector3(), forward: new Vector3(), side: new Vector3(), up: new Vector3() };
    let nearest = opening.trackAt;
    for (let off = -2; off <= 2; off += 0.01) {
      const away = (d: number): number => Math.abs(worldToCastle(drawnTrack.pointAt(world.coaster.route.wrap(d), new Vector3()), new Vector3()).x * out - CASTLE_OUTER_X - 0.1);
      if (away(opening.trackAt + off) < away(nearest)) nearest = opening.trackAt + off;
    }
    railFrameAt(drawnTrack, world.coaster.route.wrap(nearest), frame);
    for (const side of [-1, 1]) {
      const rail = worldToCastle(frame.position.clone().addScaledVector(frame.side, (side * RAIL_GAUGE) / 2), new Vector3());
      for (let i = 0; i < wide; i += 1) for (let j = 0; j < tall; j += 1) {
        if (Math.hypot(opening.minZ + (i + 0.5) * CELL - rail.z, WINDOW_SILL_Y + (j + 0.5) * CELL - rail.y) <= RAIL_RADIUS) covered[i * tall + j] = 1;
      }
    }
    // The biggest square with nothing in it.
    const square = new Uint16Array(wide * tall);
    let widest = 0;
    let where = '';
    for (let i = 0; i < wide; i += 1) for (let j = 0; j < tall; j += 1) {
      const here = i * tall + j;
      if (covered[here]) continue;
      square[here] = i && j ? 1 + Math.min(square[here - 1]!, square[here - tall]!, square[here - tall - 1]!) : 1;
      if (square[here]! > widest) {
        widest = square[here]!;
        where = `, ${((i + 1) * CELL + opening.minZ - opening.trackZ).toFixed(2)} m beside the track's middle and ${((j + 1) * CELL + WINDOW_SILL_Y - opening.trackY).toFixed(2)} m over it`;
      }
    }
    const name = `the ${opening.wall} doorway`;
    said(`  ${name}, as drawn: of ${(STEPS + 1) * 2} ways a leaf can stand, ${inTrack} are through the track (${rails.length} triangles of it near) and ${inBeam} through the beam; ${inTrain} of ${looked} places a train can be in has it in a leaf or the beam; shut, the widest gap is ${widest} cm${where}.`);
    if (rails.length < 100 || looked < 20) wrong.push(`${name}: found ${rails.length} triangles of track and ${looked} places for a train, so this shows nothing`);
    if (inTrack > 0) wrong.push(`${name}: a leaf goes through the track in ${inTrack} of ${(STEPS + 1) * 2} ways it can stand`);
    if (inBeam > 0) wrong.push(`${name}: a leaf goes through the beam in ${inBeam} of ${(STEPS + 1) * 2} ways it can stand`);
    if (inTrain > 0) wrong.push(`${name}: a car goes through a leaf or the beam`);
    // Against each rail, where a car's wheels run, a leaf cannot come any nearer and still swing.
    if (widest > 4) wrong.push(`${name}: shut, a gap ${widest} cm wide shows daylight`);
  });
  show.update(0, farOff, null);
}

// ---- 7. its doors and her
{
  let pack = true;
  player.player.wornJetpack = { get isWorn() { return pack; }, setThrust() {} } as never;
  const flier: Flier = player.player;
  /** The nearest her body is to any leaf, metres. */
  const herToLeaf = (): number => {
    let nearest = Infinity;
    const up = player.insides.body.up;
    for (const { leaves } of inside.doorways) for (const leaf of leaves) for (let h = PLAYER_RADIUS; h <= KID_HEIGHT - PLAYER_RADIUS + 1e-6; h += (KID_HEIGHT - 2 * PLAYER_RADIUS) / 6) {
      nearest = Math.min(nearest, fromLeaf(leaf, p.copy(player.position).addScaledVector(up, h)) - PLAYER_RADIUS);
    }
    return nearest;
  };
  let brushed = Infinity;
  let undrawn = 0;
  let bare = 0;
  let shutOn = 0;
  let shutBehind = 0;
  const input = (player as unknown as { input: { jump: boolean; jumpPressed: boolean; isDown(a: string): boolean } }).input;
  /** One frame: towards castle-local `(x, z)` as fast as she goes, her pack held whenever she is under `y`. */
  const fly = (x: number, y: number, z: number, push = true, dt = DT): void => {
    where();
    const to = at(x, local.y, z);
    const before = inside.doorways.map(({ open }) => open);
    const thrust = pack && local.y < y;
    const real = player.player as unknown as { flying: boolean };
    if (thrust) real.flying = true;
    (input as { isDown(a: string): boolean }).isDown = (action) => (action === 'sprint' ? true : action === 'jump' && thrust);
    player.push(dt, push ? to.x - player.position.x : 0, push ? to.z - player.position.z : 0, true);
    show.update(dt, player.position, flier);
    const moving = inside.doorways.some(({ open }, i) => open !== before[i]);
    if (moving) brushed = Math.min(brushed, herToLeaf());
    physics.step(dt);
    where();
    const x0 = Math.abs(local.x);
    const inDoorway = x0 > CASTLE_INNER_X - 0.7 && x0 < CASTLE_OUTER_X + 0.7 && local.y > WINDOW_SILL_Y - 0.5 && local.y < WINDOW_HEAD_Y && Math.abs(local.z - pass!.zAt(local.x)) < 1;
    if (inDoorway && inside.doorways[CASTLE_WINDOWS.findIndex(({ wall }) => (wall === 'east') === local.x > 0)]!.open < 1) shutOn += 1;
    const isIn = x0 < CASTLE_INNER_X && Math.abs(local.z) < CASTLE_INNER_Z && local.y > SHOW_TRENCH_Y - 0.4 && local.y < 8; // flat-ok: castle-local, the same frame
    if (isIn && !looks(at(0, 30, 40), middle)) undrawn += 1;
    if (isIn && doors.shut) shutBehind += 1;
    // Seen through the castle turned to glass, as it often is with her at its walls: never open on an empty room.
    show.wallsAreGlass = true;
    if (!doors.shut && !looks(at(0, 30, 40), middle)) bare += 1;
    show.wallsAreGlass = false;
  };
  const started = (x: number, y: number, z: number): void => {
    player.put(at(x, y, z));
    show.update(10, player.position, null);
    physics.step(0);
  };
  const y = WINDOW_SILL_Y + 0.7;
  let flights = 0;
  let missed = 0;
  for (const dt of [1 / 60, 1 / 14]) for (const { wall, minZ, maxZ } of CASTLE_WINDOWS) {
    const out = wall === 'east' ? 1 : -1;
    const z = (minZ + maxZ) / 2;
    const door = out * CASTLE_OUTER_X;
    const long = (seconds: number): number => Math.round(seconds / dt);
    // From outside: straight at it, from either side at a slant, and along the wall.
    // (Its track is solid further out than `WINDOW_ROOM`: in from beside it.)
    for (const [far, aside] of [[24, 14], [18, 14], [18, -14], [2.5, 16], [2.5, -16]] as const) {
      started(door + out * far, y, z + aside);
      flights += 1;
      let into = false;
      for (let k = 0; k < long(7) && !into; k += 1) {
        // Round to the front of the doorway, then in.
        const off = Math.abs(local.x) - CASTLE_OUTER_X;
        const lined = Math.abs(local.z - z) < 0.6 || (off < WINDOW_ROOM / 2 && off > Math.abs(local.z - z) * 1.2);
        fly(lined ? door - out * 5 : door + out * 2.2, y, z, true, dt);
        into = Math.abs(local.x) < CASTLE_INNER_X - 1;
      }
      if (!into) {
        missed += 1;
        wrong.push(`flying at the ${wall} doors from ${far} m out and ${aside} m along, she did not get in: she is at (${local.x.toFixed(1)}, ${local.y.toFixed(1)}, ${local.z.toFixed(1)})`);
      }
      // On to the middle of the hall, down, and the doors shut behind her.
      for (let k = 0; k < long(4); k += 1) fly(0, 0, pass.zAt(0), true, dt);
      // And back out the way she came as fast as she can.
      for (let k = 0; k < long(6) && Math.abs(local.x) < CASTLE_OUTER_X + 3; k += 1) fly(Math.abs(local.x) < 1 ? out * 2 : door + out * 5, y, pass.zAt(Math.min(CASTLE_INNER_X, Math.abs(local.x)) * out), true, dt);
      if (Math.abs(local.x) < CASTLE_OUTER_X + 2) {
        missed += 1;
        wrong.push(`flying out by the ${wall} doors she got no further than (${local.x.toFixed(1)}, ${local.y.toFixed(1)}, ${local.z.toFixed(1)})`);
      }
    }
    // Hovering in the doorway, then turning back halfway in.
    started(door + out * (WINDOW_ROOM - 1), y, z);
    for (let k = 0; k < long(3); k += 1) fly(door - out * 0.2, y, z, Math.abs(local.x - door) > 0.4, dt);
    for (let k = 0; k < long(8); k += 1) fly(door, y, z, Math.abs(local.x - door) > 0.4, dt);
    if (Math.abs(local.x - door) > 1.2) wrong.push(`she did not hover in the ${wall} doorway but at (${local.x.toFixed(1)}, ${local.y.toFixed(1)}, ${local.z.toFixed(1)}), so that shows nothing`);
    for (let turn = 0; turn < 4; turn += 1) {
      for (let k = 0; k < long(0.5); k += 1) fly(door - out * 5, y, z, true, dt);
      for (let k = 0; k < long(0.6); k += 1) fly(door + out * 6, y, z, true, dt);
    }
    // Up from the ground right under it, and down past it from the roof.
    started(door + out * 1.2, 0.5, z);
    for (let k = 0; k < long(1); k += 1) show.update(dt, player.position, flier), player.step(dt, 0, 0, false);
    for (let k = 0; k < long(2); k += 1) fly(door + out * 1.2, y, z, true, dt);
  }
  said(`  ${flights} flights in and out at her fastest, at 60 and 14 frames a second, ${missed} missed; a leaf never nearer than ${brushed.toFixed(2)} m to her while it moved; ${shutBehind} frames with the doors shut behind her, the show drawn in all of them.`);
  if (brushed < 0.05) wrong.push(`a moving leaf came within ${brushed.toFixed(2)} m of her`);
  if (shutOn > 0) wrong.push(`${shutOn} frames with her in a doorway and its doors not wide open`);
  if (undrawn > 0) wrong.push(`${undrawn} frames with her in there and nothing drawn`);
  if (bare > 0) wrong.push(`${bare} frames with doors open for her and an empty room to be seen through walls of glass`);
  if (shutBehind === 0) wrong.push('the doors never shut behind her, so nothing shows that it is drawn then');
  // No pack: dropped anywhere about a doorway, with the doors in any state and a train coming or not, she is never held.
  pack = false;
  (player.player as unknown as { flying: boolean }).flying = false;
  (input as { isDown(a: string): boolean }).isDown = (action) => action === 'jump' && input.jump;
  let dropped = 0;
  let held = 0;
  for (const { wall, minZ, maxZ } of CASTLE_WINDOWS) for (const off of [-0.5, 0, 0.7, 1.4, 2.2]) for (const along of [-2.4, -1.2, 0, 1.2, 2.4]) for (const up of [8.9, 5]) for (const withTrain of [false, true]) {
    const out = wall === 'east' ? 1 : -1;
    const spot = at(out * (CASTLE_OUTER_X + off), up, (minZ + maxZ) / 2 + along);
    if (!player.player.fitsAt(spot)) continue;
    dropped += 1;
    player.put(spot);
    const trackAt = CASTLE_WINDOWS.find((one) => one.wall === wall)!.trackAt;
    for (let t = 0; t < 7; t += DT) {
      if (withTrain) {
        train.distance = world.coaster.route.wrap(trackAt - 16 + t * 5);
        ride.placeCar(train);
      }
      player.push(DT, 0, 0, false);
      show.update(DT, player.position, null);
      physics.step(DT);
    }
    train.distance = home;
    ride.placeCar(train);
    // Free: she can walk off one way or another.
    const from = player.position.clone();
    let free = 0;
    for (let k = 0; k < 8 && free < 1; k += 1) {
      const a = (k * Math.PI) / 4;
      for (let t = 0; t < 0.6; t += DT) {
        player.push(DT, Math.cos(a), Math.sin(a), false);
        show.update(DT, player.position, null);
        physics.step(DT);
      }
      free = Math.max(free, player.position.distanceTo(from));
    }
    if (free < 1) {
      held += 1;
      where();
      wrong.push(`dropped ${off} m off the ${wall} wall and ${along} m along it from ${up} m up${withTrain ? ' with a train coming' : ''}, she is held at (${local.x.toFixed(1)}, ${local.y.toFixed(1)}, ${local.z.toFixed(1)})`);
    }
  }
  said(`  dropped at ${dropped} places about the doorways with no pack, half of them before a train: held in ${held}.`);
  if (dropped < 30) wrong.push(`only ${dropped} drops about the doorways`);
}

// ---- 8. the knights lit, and waving, one at a time
const waving = (show as unknown as { knights: { up: Float32Array; spots: readonly { x: number; y: number; z: number }[] } }).knights;
{
  const lights = show.lights!;
  const knights = lights.lamps.flatMap(({ knight }, i) => (knight === undefined ? [] : [i]));
  const others = lights.lamps.flatMap(({ knight }, i) => (knight === undefined ? [i] : []));
  if (mutate === 'lamps') lights.update = () => lights.levels.fill(1);
  if (mutate === 'waves') (waving as unknown as { update(): void }).update = () => waving.up.fill(1);
  const stops = world.coaster.knightStops;
  let runs = 0;
  let fastest = 0;
  let brightest = 0;
  let before: number[] = [];
  let order: number[] = [];
  let waved: number[] = [];
  const begin = (): void => {
    train.distance = home;
    ride.placeCar(train);
    car.updateMatrixWorld(true);
    parkOthers();
    for (let t = 0; t < 4; t += DT) show.update(DT, farOff, null);
    before = [...lights.levels];
    order = [];
    waved = [];
  };
  const look = (what: string, dt = DT): void => {
    const now = [...lights.levels];
    if (dt > 0) fastest = Math.max(fastest, ...now.map((level, i) => Math.abs(level - before[i]!) / dt));
    before = now;
    const lit = knights.filter((i) => now[i]! > 0.6);
    if (lit.length > 1) wrong.push(`${what}: ${lit.length} knights are lit at once`);
    for (const i of knights) if (now[i]! > 0.9 && order.at(-1) !== i) order.push(i);
    [...waving.up].forEach((up, i) => {
      if (up > 0.5 && waved.at(-1) !== i) waved.push(i);
      if (up > 0.5 && now[knights[i]!]! < 0.15) wrong.push(`${what}: knight ${i + 1} waves in the dark`);
    });
    const knight = Math.max(...knights.map((i) => now[i]! * lights.lamps[i]!.bright));
    if (lit.length > 0) brightest = Math.max(brightest, Math.max(...others.map((i) => now[i]! * lights.lamps[i]!.bright)) / knight);
  };
  const end = (what: string, want: readonly number[]): void => {
    runs += 1;
    if (order.join() !== want.join()) wrong.push(`${what}: the knights are lit in the order ${order.join(', ') || 'none'}, not ${want.join(', ')}`);
    if (waved.join() !== want.join()) wrong.push(`${what}: the knights wave in the order ${waved.join(', ') || 'none'}, not ${want.join(', ')}`);
  };
  const coaster = world.coaster as unknown as { herCar: Train | null; riding: boolean };
  const seat = train as unknown as { mount: import('three').Object3D };
  const her = new Vector3();
  for (const [what, rides, dt] of [['riding', true, DT], ['riding, at 9 frames a second', true, 1 / 9], ['a train with nobody she knows in it', false, DT]] as const) {
    begin();
    coaster.herCar = rides ? train : null;
    coaster.riding = rides;
    let paused = 0;
    let quiet = 0;
    goThrough(EASE + 8, 8, dt, () => {
      seat.mount.updateWorldMatrix(true, false);
      show.update(dt, rides ? seat.mount.getWorldPosition(her) : farOff, rides ? { isFlying: false, canFlyHere: false, riding: true } : null);
      look(what, dt);
      const at = stops.findIndex((one) => Math.abs(one.at - train.distance) < 0.02);
      if (at >= 0) paused += dt;
      if (at >= 0 && waving.up[at]! > 0.5) quiet += dt;
      if (at < 0 && !stops.some((one) => Math.abs(one.at - train.distance) < 0.9) && waving.up.some((up) => up > 0.5)) wrong.push(`${what}: a knight waves with nobody standing at him`);
    });
    end(what, knights);
    if (quiet < paused * 0.8) wrong.push(`${what}: they wave for only ${quiet.toFixed(1)} s of the ${paused.toFixed(1)} s it stands at them`);
    coaster.herCar = null;
    coaster.riding = false;
  }
  // By herself, on foot along one stage and then the other, and either way along: each as she comes to him, and nobody else.
  for (const way of [1, -1]) for (const side of [-1, 1] as const) {
    const what = `on foot, ${way > 0 ? 'the way the train goes' : 'the other way'}, on the ${side < 0 ? 'one' : 'other'} side`;
    begin();
    for (let ahead = way * -10.5; ahead * way < 10.5; ahead += way * PLAYER_MAX_SPEED * DT) {
      const x = ahead * pass.along;
      show.update(DT, at(x, SHOW_STAGE_Y, pass.zAt(x) + side * (SHOW_STAGE_GAP + 0.3)), null);
      look(what);
    }
    const mine = knights.filter((_, i) => Math.sign(waving.spots[i]!.z - pass.zAt(waving.spots[i]!.x)) === side);
    const want = way > 0 ? mine : [...mine].reverse();
    if (want.some((i, k) => order.filter((one) => mine.includes(one))[k] !== i)) wrong.push(`${what}: her own side's knights are lit in the order ${order.join(', ')}, which leaves out one of ${want.join(', ')}`);
    if (order.join() !== waved.join()) wrong.push(`${what}: ${order.join(', ')} are lit and ${waved.join(', ')} wave`);
    runs += 1;
    show.update(0, farOff, null);
  }
  train.distance = home;
  ride.placeCar(train);
  car.updateMatrixWorld(true);
  if (fastest > 6) wrong.push(`a light changes by ${fastest.toFixed(1)} of itself a second: a flicker`);
  if (brightest > 0.45) wrong.push(`something else is lit ${(brightest * 100).toFixed(0)}% as brightly as the knight she is at`);
  if (hallLight.now.x !== 0) wrong.push('the hall is dark while no picture of it is being drawn');
  said(`its 6 knights lit and waving one at a time and in order on ${runs} ways through; nothing else lit more than ${(brightest * 100).toFixed(0)}% as brightly as the knight; no light changes faster than ${fastest.toFixed(1)} a second.`);
}

// ---- 9. every knight in the picture while he is lit
{
  const lights = show.lights!;
  const spots = waving.spots;
  const seat = train as unknown as { eye: import('three').Object3D; mount: import('three').Object3D };
  const coaster = world.coaster as unknown as { herCar: Train | null; riding: boolean; rideView: unknown; glance: number; lookAtKnights(dt: number): void };
  const shadows = lights.shadows as unknown as { of: number[]; parts: import('three').InstancedMesh[]; add(...all: unknown[]): void };
  if (mutate === 'shadow') shadows.add = () => {};
  if (mutate === 'stiff') {
    const add = shadows.add.bind(shadows);
    const first = new Map<unknown, Matrix4>();
    shadows.add = (...all) => {
      if (!first.has(all[0])) first.set(all[0], (all[6] as Matrix4).clone());
      add(...all.slice(0, 6), first.get(all[0]));
    };
  }
  if (mutate === 'glance') coaster.lookAtKnights = () => {};
  const eye = new PerspectiveCamera(62, 1, 0.05, 500);
  eye.rotation.order = 'YXZ';
  eye.rotation.set(-0.06, 0, 0);
  eye.position.set(0, CART_EYE_HEIGHT - CART_SEAT_HEIGHT, 0);
  seat.eye.add(eye);
  coaster.herCar = train;
  coaster.riding = true;
  coaster.rideView = { camera: eye, heading: 0 };
  const flier: Flier = { isFlying: false, canFlyHere: false, riding: true };
  const her = new Vector3();
  const q = new Vector3();
  /** Where the waving arm's shadow falls, corner by corner, in the root's frame, from what the shader is given: null for a corner's that is on nothing, or out of his lamp's light. */
  const armShadow = (slot: number): (Vector3 | null)[] => {
    const spot = hallLight.cast.getComponent(slot);
    const lamp = new Vector3().copy(hallLight.spot[spot]! as unknown as Vector3);
    const way = hallLight.way[spot]!;
    const back = hallLight.castTo[slot]!.clone().invert();
    const points = (part: import('three').InstancedMesh): Vector3[] => {
      const placed = new Matrix4();
      part.getMatrixAt(slot, placed);
      placed.premultiply(back);
      const from = part.geometry.getAttribute('position');
      return Array.from({ length: from.count }, (_, k) => new Vector3().fromBufferAttribute(from, k).applyMatrix4(placed));
    };
    const [body, arm] = shadows.parts;
    const floor = Math.min(...points(body!).map(({ y }) => y));
    return points(arm!).map((point) => {
      const ray = point.clone().sub(lamp);
      const down = (floor - lamp.y) / ray.y;
      const out = (Math.sign(ray.z) * CASTLE_INNER_Z - lamp.z) / ray.z;
      const far = Math.min(down > 1 ? down : Infinity, out > 1 ? out : Infinity);
      if (!Number.isFinite(far)) return null;
      const fell = lamp.clone().addScaledVector(ray, far);
      return ray.normalize().dot(way as unknown as Vector3) < way.w || fell.distanceTo(point) < 0.3 ? null : fell;
    });
  };
  for (const [name, wide, high] of [['upright, 390 by 844', 390, 844], ['wide, 1280 by 720', 1280, 720]] as const) {
    fitCameraToViewport(eye, 62, wide, high);
    const seen = spots.map(() => ({ all: 0, light: 0, least: 1 }));
    const hands = spots.map(() => ({ light: 0, cast: 0, least: 1, from: [] as Vector3[], to: [] as Vector3[] }));
    let dark = 0;
    let most = 0;
    let fastest = 0;
    let before = 0;
    coaster.glance = 0;
    goThrough(EASE + 8, 12, DT, () => {
      coaster.lookAtKnights(DT);
      ride.placeCar(train);
      seat.mount.updateWorldMatrix(true, false);
      show.update(DT, seat.mount.getWorldPosition(her), flier);
      most = Math.max(most, Math.abs(coaster.glance));
      fastest = Math.max(fastest, Math.abs(coaster.glance - before) / DT);
      before = coaster.glance;
      eye.updateWorldMatrix(true, false);
      eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
      show.showFor(eye);
      dark += shadows.of.filter((i) => lights.levels[i]! <= 0).length;
      spots.forEach((_, i) => {
        if (waving.up[i]! < 1 || lights.levels[i]! < 0.9) return;
        const one = hands[i]!;
        one.light += DT;
        const slot = shadows.of.indexOf(i);
        const fell = slot < 0 ? [] : armShadow(slot);
        const share = fell.filter((one) => one).length / (fell.length || 1);
        one.least = Math.min(one.least, share);
        if (share > 0.4) one.cast += DT;
        fell.forEach((at, k) => {
          if (!at) return;
          (one.from[k] ??= at.clone()).min(at);
          (one.to[k] ??= at.clone()).max(at);
        });
      });
      spots.forEach((spot, i) => {
        if (lights.levels[i]! < 0.5) return;
        // Him with his arm up, as a cut-out standing square to her.
        const from = worldToCastle(eye.getWorldPosition(q), q);
        const away = Math.hypot(from.x - spot.x, from.z - spot.z);
        const [ax, az] = [(from.z - spot.z) / away, -(from.x - spot.x) / away];
        let points = 0;
        let inside = 0;
        for (let across = -0.7; across < 0.71; across += 0.2) {
          for (let up = 0.1; up < 2.6; up += 0.25) {
            const p = at(spot.x + ax * across, spot.y + up, spot.z + az * across).applyMatrix4(eye.matrixWorldInverse);
            const ahead = p.z < 0;
            p.applyMatrix4(eye.projectionMatrix);
            points += 1;
            if (ahead && Math.abs(p.x) < 1 && Math.abs(p.y) < 1) inside += 1;
          }
        }
        const one = seen[i]!;
        one.all += (inside / points) * DT;
        one.light += DT;
        one.least = Math.min(one.least, inside / points);
      });
    });
    const degrees = (angle: number): string => ((angle * 180) / Math.PI).toFixed(0);
    said(`  ${name}: ${seen.map(({ all, light, least }, i) => `knight ${i + 1} ${((all / light) * 100).toFixed(0)}% of him in the picture over the ${light.toFixed(1)} s he is lit, ${(least * 100).toFixed(0)}% at the least`).join('; ')}. Her view turns ${degrees(most)} degrees at most, ${degrees(fastest)} a second.`);
    seen.forEach(({ all, light, least }, i) => {
      if (!(all / light >= 0.95) || least < 0.8) wrong.push(`${name}: knight ${i + 1} is ${((all / light) * 100).toFixed(0)}% in the picture while lit, ${(least * 100).toFixed(0)}% at the least`);
    });
    const moved = hands.map(({ from, to }) => Math.max(0, ...from.flatMap((low, k) => (low ? [low.distanceTo(to[k]!)] : []))));
    said(`  ${name}: ${hands.map(({ light, cast, least }, i) => `knight ${i + 1}'s waving arm has its shadow in his light for ${cast.toFixed(1)} of ${light.toFixed(1)} s, ${(least * 100).toFixed(0)}% of it at the least, and it moves ${moved[i]!.toFixed(2)} m`).join('; ')}.`);
    hands.forEach(({ light, cast }, i) => {
      if (!(light > 1) || cast < light * 0.95) wrong.push(`${name}: knight ${i + 1} waves in his light for ${light.toFixed(1)} s, and his arm's shadow is in it for ${cast.toFixed(1)}`);
      else if (moved[i]! < 0.25) wrong.push(`${name}: knight ${i + 1}'s shadow does not wave: its arm moves ${moved[i]!.toFixed(2)} m`);
    });
    if (dark > 0) wrong.push(`${name}: a knight in the dark has a shadow, in ${dark} pictures`);
    if (fastest > (30 * Math.PI) / 180) wrong.push(`${name}: her view swings ${degrees(fastest)} degrees a second`);
    if (coaster.glance !== 0) wrong.push(`${name}: her view does not come back`);
  }
  coaster.herCar = null;
  coaster.riding = false;
  coaster.rideView = null;
  coaster.glance = 0;
  eye.removeFromParent();
  train.distance = home;
  ride.placeCar(train);
}

if (wrong.length > 0) {
  console.error('check:castle-show: FAILED');
  for (const line of wrong) console.error(`  - ${line}`);
  process.exitCode = 1;
}
