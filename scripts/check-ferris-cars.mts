/**
 * **The Space Ferris Wheel's cars touch nothing, and swing as they should**
 * (Jim, 28 Dec 2026: *"make them not overlap the circular structure, and hang
 * down with realistic physics"*).
 *
 * 1. **Clear**, measured on the drawn meshes of the built park: of the rims,
 *    rays, sun, orbits and planets; of the car in front and the one behind; of
 *    the legs, launch pad, kiosk and sign, and everything else the park stands
 *    near it. All the way round, and at the furthest a
 *    car can swing. A car is turned about its bar against the wheel through a
 *    whole circle, which is every place on the wheel and every swing at once.
 *    What it hangs from, the bar through its sleeve, is left out.
 *    The rims, stars and planets, which go round too, are measured the same way.
 *    And no part of it is ever outside the ground the park keeps for it
 *    (`PLOT_RADII`), which is what every rail and plot is laid round.
 * 2. **Over her head**, on the grass and on the launch pad.
 * 3. **The swing**: it moves, stays small, dies away, is the same at 30 frames
 *    a second as at 120, and takes a long pause without a jolt.
 *
 * Distances are from points spread over a car's faces to the other mesh, so a
 * car through something is one with points nearer than they are apart. A car
 * moved sideways into the rays must be caught first, or the measure is broken.
 */
import './headless-canvas.mjs';
import { Box3, Euler, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Sphere, Triangle, Vector3, type BufferGeometry, type Object3D } from 'three';
import { buildHeadlessPark } from './park-harness.mts';
import { CAR_COUNT, CAR_KINDS, CAR_PIVOT_Y, carKindAt, type CarKind } from '../src/minigames/ferrisWheel/carPlan.ts';
import { CAR_MAX_SWING, createCarSwing } from '../src/minigames/ferrisWheel/carSwing.ts';
import { BAR_RADIUS, RIM_HALF_GAP, WHEEL_RADIUS } from '../src/minigames/ferrisWheel/spaceWheel.ts';
import { FERRIS_DECK_HEIGHT, FERRIS_DECK_RECT } from '../src/minigames/ferrisWheel/wheelPlan.ts';
import { createParkTurn, wheelAngle } from '../src/minigames/ferrisWheel/parkTurn.ts';
import { HUB_Y } from '../src/minigames/ferrisWheel/wheelProp.ts';
import { HOOK_AT, LET_GO_AT, RIDE_END, SPACE_FROM, SPACE_TO, TOP_AT, armsOpen, flightHeight, herManner, manner, seenFromOutside, wheelTurn } from '../src/minigames/ferrisWheel/flight.ts';
import { awayAt, type Flyer } from '../src/minigames/ferrisWheel/convoy.ts';
import { frameFromOutside } from '../src/minigames/ferrisWheel/outsideView.ts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { PLANET_RADIUS } from '../src/world/geo/index.ts';
import { PLOT_RADII } from '../src/world/plotRadii.ts';

/** How far apart the points on a car's faces are at most, and the least room a car must have, metres. */
const SPACING = 0.1;
const ROOM = 0.12;
const TURN = Math.PI * 2;
const failures: string[] = [];
const say = (ok: boolean, line: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`);
  if (!ok) failures.push(line);
};

// --- meshes as trees of triangles ---------------------------------------------------------

interface Node {
  readonly box: Box3;
  readonly parts: readonly Node[];
  readonly triangles: readonly Triangle[];
}

function trianglesOf(geometry: BufferGeometry, matrix: Matrix4): Triangle[] {
  const at = geometry.getAttribute('position');
  const index = geometry.index;
  const corner = (i: number): Vector3 => new Vector3().fromBufferAttribute(at, index ? index.getX(i) : i).applyMatrix4(matrix);
  const out: Triangle[] = [];
  for (let i = 0; i + 2 < (index ? index.count : at.count); i += 3) {
    const triangle = new Triangle(corner(i), corner(i + 1), corner(i + 2));
    if (triangle.getArea() > 1e-9) out.push(triangle);
  }
  return out;
}

function tree(triangles: Triangle[]): Node {
  const box = new Box3();
  for (const t of triangles) box.expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c);
  if (triangles.length <= 6) return { box, parts: [], triangles };
  const size = box.getSize(new Vector3());
  const axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
  const sorted = [...triangles].sort((p, q) => p.a[axis] + p.b[axis] + p.c[axis] - q.a[axis] - q.b[axis] - q.c[axis]);
  const half = sorted.length >> 1;
  return { box, parts: [tree(sorted.slice(0, half)), tree(sorted.slice(half))], triangles: [] };
}

const closest = new Vector3();
/** From `point` to the nearest face of `node`, if it is nearer than `least`; else `least`. */
function nearest(node: Node, point: Vector3, least: number): number {
  if (node.box.distanceToPoint(point) >= least) return least;
  let best = least;
  for (const t of node.triangles) best = Math.min(best, t.closestPointToPoint(point, closest).distanceTo(point));
  for (const part of node.parts) best = nearest(part, point, best);
  return best;
}

function spread(triangles: readonly Triangle[]): Vector3[] {
  const seen = new Map<string, Vector3>();
  for (const { a, b, c } of triangles) {
    const steps = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / SPACING));
    for (let i = 0; i <= steps; i += 1) for (let j = 0; i + j <= steps; j += 1) {
      const p = a.clone().multiplyScalar(1 - (i + j) / steps).addScaledVector(b, i / steps).addScaledVector(c, j / steps);
      seen.set(`${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`, p);
    }
  }
  return [...seen.values()];
}

/** The least distance from any of `points`, moved by `matrix`, to `node`; no more than `least`. */
function gap(points: readonly Vector3[], matrix: Matrix4, node: Node, least = 1): number {
  let best = least;
  for (const point of points) best = nearest(node, moved.copy(point).applyMatrix4(matrix), best);
  return best;
}
const moved = new Vector3();

// --- the wheel in the built park ------------------------------------------------------------

const { world, scene } = buildHeadlessPark();
scene.updateMatrixWorld(true);
const plot = world.anchorPlots.getGroup('ferrisWheel');
const prop = plot?.getObjectByName('prop.ferrisWheel');
const wheelRoot = prop?.getObjectByName('space-wheel');
if (!plot || !prop || !wheelRoot) throw new Error('check:ferris-cars: the park has no space wheel');
plot.updateMatrixWorld(true);

const wheel: Triangle[] = [];
const cars = new Map<CarKind, Triangle[]>(CAR_KINDS.map((kind) => [kind, []]));
const bars = Array.from({ length: CAR_COUNT }, (_, i) => [-Math.cos((i / CAR_COUNT) * TURN) * WHEEL_RADIUS, Math.sin((i / CAR_COUNT) * TURN) * WHEEL_RADIUS] as const);
/** Is it part of the bar itself, that the car's sleeve goes round? */
const isBar = (t: Triangle): boolean =>
  [t.a, t.b, t.c].every((p) => Math.abs(p.x) <= RIM_HALF_GAP + 0.01 && bars.some(([y, z]) => Math.hypot(p.y - y, p.z - z) < BAR_RADIUS + 0.01));
const turning = wheelRoot.getObjectByName('wheel');
if (!turning) throw new Error('check:ferris-cars: nothing on the wheel turns');
const still: Triangle[] = [];
const inWheel = turning.matrixWorld.clone().invert();
const inRoot = wheelRoot.matrixWorld.clone().invert();
const isUnder = (node: Object3D | null, root: Object3D): boolean => node !== null && (node === root || isUnder(node.parent, root));
const eachMesh = (from: Object3D, visit: (mesh: Mesh, matrices: Matrix4[]) => void): void => {
  from.traverseVisible((node) => {
    if (!(node instanceof Mesh)) return;
    if (node instanceof InstancedMesh) {
      visit(node, Array.from({ length: node.count }, (_, i) => {
        const at = new Matrix4();
        node.getMatrixAt(i, at);
        return at.premultiply(node.matrixWorld);
      }));
    } else visit(node, [node.matrixWorld]);
  });
};
const onTheWheel = new Set<Object3D>();
wheelRoot.traverse((node) => onTheWheel.add(node));
eachMesh(turning, (mesh, matrices) => {
  for (const at of matrices) for (const t of trianglesOf(mesh.geometry, inWheel.clone().multiply(at))) if (!isBar(t)) wheel.push(t);
});
const inCar = new Matrix4().makeTranslation(0, -CAR_PIVOT_Y, 0);
for (const kind of CAR_KINDS) {
  for (const part of [`car-${kind}`, `car-${kind}-lamps`, `car-${kind}-glass`]) {
    const mesh = wheelRoot.getObjectByName(part);
    if (!(mesh instanceof Mesh)) throw new Error(`check:ferris-cars: no ${part} on the wheel`);
    // Hung from the middle of its bar.
    cars.get(kind)!.push(...trianglesOf(mesh.geometry as BufferGeometry, inCar));
  }
}
/** What moves about, and is never higher than somebody's head; and the ride's own copy of all this. */
const GROUND = /^(terrain|sky|npc|parade|player)/;
let others = 0;
const near = new Sphere();
eachMesh(scene, (mesh, matrices) => {
  if (onTheWheel.has(mesh) || GROUND.test(mesh.name)) return;
  const mine = isUnder(mesh, plot);
  mesh.geometry.computeBoundingSphere();
  for (const at of matrices) {
    const here = inRoot.clone().multiply(at);
    if (!mine) {
      near.copy(mesh.geometry.boundingSphere!).applyMatrix4(here);
      if (near.center.length() - near.radius > PLOT_RADII.ferrisWheel + 2) continue;
    }
    const all = trianglesOf(mesh.geometry, here);
    // The grass and what lies on it are nobody's to bump into: she is measured against them below.
    const up = mine ? all : all.filter((t) => t.a.length() < PLOT_RADII.ferrisWheel + 3 && Math.max(t.a.y, t.b.y, t.c.y) > -HUB_Y + 0.6);
    if (!mine) others += up.length;
    still.push(...up);
  }
});
if (others < 100) throw new Error(`check:ferris-cars: only ${others} triangles of the rest of the park near the wheel: the measure looks at nothing`);
console.log(`check:ferris-cars: ${wheel.length} triangles of wheel, ${still.length} of legs, launch pad, kiosk, sign and (${others}) the park round it, ${[...cars].map(([kind, t]) => `${kind} ${t.length}`).join(', ')}`);

const wheelTree = tree(wheel);
const stillTree = tree(still);
const points = new Map(CAR_KINDS.map((kind) => [kind, spread(cars.get(kind)!)]));
const trees = new Map(CAR_KINDS.map((kind) => [kind, tree(cars.get(kind)!)]));

/** A car hung at bearing `a`, tilted by `tilt`, in the wheel root's own frame. */
const hung = (a: number, tilt: number): Matrix4 =>
  new Matrix4().makeTranslation(0, -Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS).multiply(new Matrix4().makeRotationX(-tilt));
const TILTS = [-CAR_MAX_SWING, 0, CAR_MAX_SWING];
const STEP = (3 * Math.PI) / 180;

// The control: the same measure must see a car that is through the rim.
const pushed = gap(points.get('saucer')!, new Matrix4().makeTranslation(0.4, 0, 0).multiply(hung(0, Math.PI)), wheelTree);
if (pushed > 0.06) throw new Error(`check:ferris-cars: a car pushed 0.4 m into the rays measured ${pushed.toFixed(3)} m clear of it: the measure is broken`);

// What the axle carries, against what holds it up and what stands round it; but for the axle itself and the legs' tops on it.
{
  const rims = spread(wheel).filter((p) => Math.hypot(p.y, p.z) > 1.6);
  let least = 1;
  let out = 0;
  for (const p of rims) out = Math.max(out, Math.hypot(p.y, p.z));
  for (let turn = 0; turn < TURN / CAR_COUNT * 4; turn += STEP * 2) least = gap(rims, new Matrix4().makeRotationX(turn), stillTree, least);
  say(least >= ROOM, `the rims, rays, planets and stars: ${least.toFixed(2)} m from the legs and the park at their nearest`);
  for (const mine of points.values()) for (const p of mine) out = Math.max(out, WHEEL_RADIUS * Math.sin(1) + Math.hypot(p.y, p.z), WHEEL_RADIUS + Math.abs(p.z) + Math.abs(p.y) * Math.sin(CAR_MAX_SWING));
  say(out < PLOT_RADII.ferrisWheel, `nothing of it is ever more than ${out.toFixed(2)} m from the axle in plan; the park keeps ${PLOT_RADII.ferrisWheel} m`);
}

for (const kind of CAR_KINDS) {
  const mine = points.get(kind)!;
  let fromWheel = 1;
  for (let turn = 0; turn < TURN; turn += STEP) fromWheel = gap(mine, hung(0, turn), wheelTree, fromWheel);
  say(fromWheel >= ROOM, `${kind}: ${fromWheel.toFixed(2)} m from the wheel at its nearest`);

  let fromStill = 1;
  let low = Infinity;
  let lowOverPad = Infinity;
  for (let a = 0; a < TURN; a += STEP) for (const tilt of TILTS) {
    const at = hung(a, tilt);
    fromStill = gap(mine, at, stillTree, fromStill);
    for (const point of mine) {
      moved.copy(point).applyMatrix4(at);
      const y = HUB_Y + moved.y;
      low = Math.min(low, y);
      if (moved.z >= FERRIS_DECK_RECT.x0 && moved.z <= FERRIS_DECK_RECT.x1) lowOverPad = Math.min(lowOverPad, y);
    }
  }
  say(fromStill >= ROOM, `${kind}: ${fromStill.toFixed(2)} m from the legs, launch pad, kiosk and sign at its nearest`);
  say(low >= KID_HEIGHT, `${kind}: never lower than ${low.toFixed(2)} m over the grass; a child is ${KID_HEIGHT} m`);
  say(lowOverPad >= FERRIS_DECK_HEIGHT + KID_HEIGHT, `${kind}: never lower than ${lowOverPad.toFixed(2)} m over the launch pad; a child on it reaches ${(FERRIS_DECK_HEIGHT + KID_HEIGHT).toFixed(2)} m`);
}

for (let car = 0; car < CAR_COUNT; car += 1) {
  const [mine, next] = [carKindAt(car), carKindAt(car + 1)];
  let least = 2;
  for (let a = 0; a < TURN; a += STEP * 2) for (const tilt of TILTS) for (const other of TILTS) {
    const between = hung(a + TURN / CAR_COUNT, other).invert().multiply(hung(a, tilt));
    least = gap(points.get(mine)!, between, trees.get(next)!, least);
  }
  say(least >= ROOM, `${mine} and the ${next} beside it: ${least.toFixed(2)} m apart at their nearest`);
}

// --- the swing ---------------------------------------------------------------------------------

const swings = [
  { what: 'in the park', angleAt: wheelAngle, seconds: 200, hub: PLANET_RADIUS + HUB_Y, most: 0.12 },
  { what: 'in the ride', angleAt: wheelTurn, seconds: Math.floor(RIDE_END), hub: PLANET_RADIUS + HUB_Y, most: 0.12 },
];
for (const { what, angleAt, seconds, hub, most } of swings) {
  const make = () => createCarSwing({ radius: WHEEL_RADIUS, hubFromPlanetCentre: hub });
  const run = (fps: number): { at: number[]; widest: number; fastest: number } => {
    const swing = make();
    const at: number[] = [];
    let widest = 0;
    let fastest = 0;
    let before = 0;
    for (let frame = 0; frame <= seconds * fps; frame += 1) {
      swing.advanceTo(frame / fps, angleAt);
      if (frame === 5 * fps) swing.nudge(0, 0.13);
      for (const tilt of swing.tilt) widest = Math.max(widest, Math.abs(tilt));
      if (frame > 0) fastest = Math.max(fastest, Math.abs(swing.tilt[0]! - before) * fps);
      before = swing.tilt[0]!;
      if (frame % fps === 0) at.push(...swing.tilt);
    }
    return { at, widest, fastest };
  };
  const [slow, fast] = [run(30), run(120)];
  const apart = Math.max(...slow.at.map((tilt, i) => Math.abs(tilt - fast.at[i]!)));
  say(apart < 0.005, `${what}: at 30 and at 120 frames a second the cars are never more than ${apart.toFixed(4)} rad apart`);
  say(fast.widest > 0.01 && fast.widest < most, `${what}: the widest swing is ${fast.widest.toFixed(3)} rad (more than 0.01, less than ${most})`);
  say(fast.fastest < 0.25, `${what}: the fastest is ${fast.fastest.toFixed(3)} rad a second (less than 0.25)`);

  const rocked = make();
  rocked.advanceTo(0, () => 1);
  rocked.nudge(2, 0.3);
  let first = 0;
  for (let t = 0; t < 8; t += 1 / 60) {
    rocked.advanceTo(t, () => 1);
    first = Math.max(first, Math.abs(rocked.tilt[2]!));
  }
  // On a round world it comes to rest leaning a hair: what is measured is how much it still moves.
  let [low, high] = [Infinity, -Infinity];
  for (let t = 8; t < 60; t += 1 / 60) {
    rocked.advanceTo(t, () => 1);
    if (t < 50) continue;
    low = Math.min(low, rocked.tilt[2]!);
    high = Math.max(high, rocked.tilt[2]!);
  }
  const last = (high - low) / 2;
  say(first > 0.03 && last < first / 20, `${what}: a push of 0.3 rad a second swings it ${first.toFixed(3)} rad, and ${last.toFixed(4)} rad after most of a minute`);

  const held = make();
  for (let t = 0; t < 20; t += 1 / 60) held.advanceTo(t, angleAt);
  const was = held.tilt[0]!;
  held.advanceTo(3600, angleAt);
  const jolt = Math.abs(held.tilt[0]! - was);
  say(Number.isFinite(jolt) && jolt < 0.1, `${what}: an hour's pause moves it ${jolt.toFixed(3)} rad`);
}

// --- bringing round the car she chose ------------------------------------------------------------
{
  const DT = 1 / 60;
  let longest = 0;
  let furthest = 0;
  let widest = 0;
  let jump = 0;
  const wrong: string[] = [];
  for (let start = 0; start < 160; start += 1.7) for (const kind of CAR_KINDS) {
    const going = createParkTurn();
    const swing = createCarSwing({ radius: WHEEL_RADIUS, hubFromPlanetCentre: PLANET_RADIUS + HUB_Y });
    for (let t = 0; t < start; t += DT) going.advance(DT);
    swing.advanceTo(going.time, going.angleAt);
    const from = going.angleAt(going.time);
    going.bringCar(kind);
    let asked = 0;
    let at = from;
    while (going.bringing && asked < 20) {
      going.advance(DT);
      asked += DT;
      swing.steadied = going.steadied;
      swing.advanceTo(going.time, going.angleAt);
      if (going.bringing) {
        const now = going.angleAt(going.time);
        jump = Math.max(jump, Math.abs(now - at) / DT);
        at = now;
      }
      widest = Math.max(widest, ...swing.tilt.map(Math.abs));
    }
    const turnedBy = Math.abs(at - from);
    longest = Math.max(longest, asked);
    furthest = Math.max(furthest, turnedBy);
    if (carKindAt(going.carAtThePad) !== kind) wrong.push(`${kind} from ${start.toFixed(1)} s`);
  }
  say(wrong.length === 0, `whichever car she chooses, one of that kind comes to the launch pad${wrong.length ? `; not ${wrong.slice(0, 4).join(', ')}` : ''}`);
  say(longest < 6.5 && furthest < TURN / 4 + 0.1, `it is there within ${longest.toFixed(1)} s (less than 6.5), turning ${furthest.toFixed(2)} rad at the most: the nearer of the two`);
  say(widest < CAR_MAX_SWING * 0.95 && jump < 0.6, `on the way no car swings more than ${widest.toFixed(3)} rad (its stop is ${CAR_MAX_SWING}), nor does the wheel turn faster than ${jump.toFixed(2)} rad a second`);
}

// --- letting go and hooking on -------------------------------------------------------------------
//
// Followed at 240 frames a second through the whole ride: her car's place along
// the wheel's up and round it, and its lean. A jump in any of them, or in its
// speed, is a step far bigger than the ones beside it.
for (const kind of CAR_KINDS) {
  const DT = 1 / 240;
  const swing = createCarSwing({ radius: WHEEL_RADIUS, hubFromPlanetCentre: PLANET_RADIUS + HUB_Y, cars: [0] });
  const moving = { bob: 0, nod: 0, roll: 0 };
  let before: number[] | null = null;
  let speed: number[] | null = null;
  const worst = { step: 0, kick: 0, at: 0 };
  let onTheWheel = true;
  let atHook = 0;
  for (let t = 0; t < RIDE_END; t += DT) {
    swing.advanceTo(t, wheelTurn);
    manner(kind, t, herManner(t), moving);
    if (t > 60 && t < 60 + DT) swing.nudge(0, 0.05);
    const a = wheelTurn(t);
    const up = flightHeight(t) * 324;
    // Only at the ends of the flight: in the middle of it she is meant to be fast.
    const near = Math.min(Math.abs(t - LET_GO_AT), Math.abs(t - HOOK_AT)) < 0.4;
    const now = [-Math.cos(a) * WHEEL_RADIUS + up + moving.bob, Math.sin(a) * WHEEL_RADIUS, moving.nod - swing.tilt[0]!, moving.roll];
    if (up > 1e-9 && a < Math.PI - 1e-9) onTheWheel = false;
    if (up > 1e-9 && armsOpen(t) < 1 - 1e-9) onTheWheel = false;
    const v = before ? now.map((n, i) => (n - before![i]!) / DT) : null;
    if (near && v && speed) {
      worst.step = Math.max(worst.step, ...v.map(Math.abs));
      const kick = Math.max(...v.map((n, i) => Math.abs(n - speed![i]!)));
      if (kick > worst.kick) Object.assign(worst, { kick, at: t });
    }
    if (Math.abs(t - HOOK_AT) < DT) atHook = Math.abs(swing.tilt[0]!);
    before = now;
    speed = v;
  }
  say(worst.step < 0.6 && worst.kick < 0.02, `${kind}: letting go and hooking on, it never moves faster than ${worst.step.toFixed(3)} m/s or rad/s, nor changes that by more than ${worst.kick.toFixed(4)} in a 240th of a second`);
  say(onTheWheel, `${kind}: on the wheel's circle until the top, and off it only with its bar out of the way`);
  say(atHook < 0.005, `${kind}: hooking on, it swings ${atHook.toFixed(4)} rad (less than 0.005)`);
}
say(TOP_AT < LET_GO_AT && LET_GO_AT < SPACE_FROM && SPACE_FROM < SPACE_TO && SPACE_TO < HOOK_AT, 'round, off, space, home, in that order');

// --- the other children's cars, which fly too --------------------------------------------------
//
// Every car off the wheel, all the while the wheel can be seen: against the wheel,
// the cars on it, one another, her own, and the camera that looks at hers from
// outside. By the balls round them first, and by their faces where those touch.
{
  const CLIMB = 324;
  const middle = new Vector3(0, -1.6, 0);
  const about = new Map(CAR_KINDS.map((kind) => [kind, Math.max(...points.get(kind)!.map((p) => p.distanceTo(middle)))]));
  const flyer: Flyer = { x: 0, y: 0, z: 0, hangs: 0, much: 0, burn: 0 };
  const poses = Array.from({ length: CAR_COUNT }, () => ({ at: new Matrix4(), ball: new Vector3(), away: false }));
  const swing = createCarSwing({ radius: WHEEL_RADIUS, hubFromPlanetCentre: PLANET_RADIUS + HUB_Y });
  const moving = { bob: 0, nod: 0, roll: 0 };
  const camera = new PerspectiveCamera();
  const floor = new Vector3();
  const pose = (car: number, t: number, side: number): void => {
    const into = poses[car]!;
    const a = wheelTurn(t) + (car / CAR_COUNT) * TURN;
    into.away = awayAt(car, t, side, CLIMB, WHEEL_RADIUS, flyer);
    if (!into.away) Object.assign(flyer, { x: 0, y: -Math.cos(a) * WHEEL_RADIUS, z: Math.sin(a) * WHEEL_RADIUS, hangs: 1, much: 0 });
    if (car === 0) {
      flyer.y += flightHeight(t) * CLIMB;
      flyer.much = herManner(t);
      into.away = flightHeight(t) > 0;
    }
    manner(carKindAt(car), t, flyer.much, moving);
    into.at.makeTranslation(flyer.x, flyer.y + moving.bob, flyer.z).multiply(new Matrix4().makeRotationFromEuler(new Euler(moving.nod - swing.tilt[car]! * flyer.hangs, 0, moving.roll)));
    into.ball.copy(middle).applyMatrix4(into.at);
  };
  for (const side of [1, -1]) {
    let [cars2, rims, lens, kick, where, met, hit] = [9, 9, 99, 0, '', '', ''];
    const flown = new Set<number>();
    const place = Array.from({ length: CAR_COUNT }, () => ({ at: new Vector3(), speed: new Vector3(), known: 0 }));
    const DT = 1 / 240;
    for (let frame = 0; frame * DT < RIDE_END; frame += 1) {
      const t = frame * DT;
      if (t > SPACE_FROM && t < SPACE_TO) {
        for (const p of place) p.known = 0;
        continue;
      }
      swing.advanceTo(t, wheelTurn);
      for (let car = 0; car < CAR_COUNT; car += 1) {
        pose(car, t, side);
        if (poses[car]!.away && car > 0) flown.add(car);
        const [p, now] = [place[car]!, new Vector3().setFromMatrixPosition(poses[car]!.at)];
        const speed = now.clone().sub(p.at).divideScalar(DT);
        if (p.known > 1 && speed.distanceTo(p.speed) > kick) [kick, where] = [speed.distanceTo(p.speed), `car ${car} at ${t.toFixed(2)} s`];
        p.at.copy(now);
        p.speed.copy(speed);
        p.known += 1;
      }
      if (frame % 24 !== 0) continue;
      const turned = new Matrix4().makeRotationX(wheelTurn(t));
      for (let car = 0; car < CAR_COUNT; car += 1) {
        const { at, ball, away } = poses[car]!;
        if (!away) continue;
        const [kind, size] = [carKindAt(car), about.get(carKindAt(car))!];
        if (car > 0 && ball.length() < size + WHEEL_RADIUS + 1.2) {
          const free = gap(points.get(kind)!, turned.clone().multiply(at), wheelTree, Math.min(rims, 1));
          if (free < rims) [rims, hit] = [free, `car ${car} at ${t.toFixed(1)} s`];
        }
        for (let other = 0; other < CAR_COUNT; other += 1) {
          if (other === car) continue;
          const free = ball.distanceTo(poses[other]!.ball) - size - about.get(carKindAt(other))!;
          if (free >= cars2) continue;
          const really = free > 0.5 ? free : gap(points.get(kind)!, poses[other]!.at.clone().invert().multiply(at), trees.get(carKindAt(other))!, Math.min(cars2, 1));
          if (really < cars2) [cars2, met] = [really, `cars ${car} and ${other} at ${t.toFixed(1)} s`];
        }
      }
      if (seenFromOutside(t)) {
        floor.setFromMatrixPosition(poses[0]!.at).y -= CAR_PIVOT_Y;
        for (const turnedBy of [-0.6, 0, 0.6]) {
          frameFromOutside(camera, floor, t, side, turnedBy, false);
          for (let car = 1; car < CAR_COUNT; car += 1) if (poses[car]!.away) lens = Math.min(lens, camera.position.distanceTo(poses[car]!.ball) - about.get(carKindAt(car))!);
        }
      }
    }
    say(flown.size === CAR_COUNT - 1, `watched from side ${side}: ${flown.size} other cars fly`);
    // Side by side on the wheel two of them hang 0.28 m apart, and that is where each sets out from.
    say(cars2 >= 0.24, `none comes nearer than ${cars2.toFixed(2)} m to another car, hers among them (${met})`);
    say(rims >= ROOM, `nor than ${rims.toFixed(2)} m to the wheel it leaves or comes back to (${hit})`);
    say(lens > 1.5, `nor than ${lens.toFixed(1)} m to the camera that watches her from outside`);
    say(kick < 0.05, `none is jolted: no change of speed over ${kick.toFixed(3)} m/s in a 240th of a second (${where})`);
  }
}

if (failures.length > 0) {
  console.error(`\ncheck:ferris-cars: ${failures.length} failed.`);
  process.exit(1);
}
console.log('check:ferris-cars: every car is clear of everything, all the way round.');
