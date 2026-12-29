/**
 * **The pictures in the fireworks, and the button that ends the show.**
 *
 * ```
 * pnpm run check:fireworks
 * ```
 *
 * The show is played in a headless park and its own camera and sparks are read:
 *
 * 1. **The button** (`ui/ScreenControls.ts`) says "End show" over the fireworks,
 *    seen and spoken alike, and "End ride" over a ride, before and after.
 * 2. **Each picture**, on a phone upright and sideways and on a wide screen, is
 *    to be read for a second and a half of its own shot, its sparks near their places,
 *    and on them at its best moment; and all that time every spark of it
 *    is in the frame and clear of the button, it is square to the camera, its
 *    right is the screen's right, and nothing in the park stands before it.
 * 3. **It has the sky to itself**: no other shell bursts while it hangs.
 * 4. **It falls**: every spark bends down at every moment, and none stands still. And so
 *    it does, only slower, for a child who has asked for less motion.
 * 5. **By night only**: by day she is told so and nothing starts. From her press until
 *    she is let go, at the end or before, the clock reads the same, and then goes on.
 * 6. **In rain and snow too**: in rain she and the crowd are under umbrellas, none of them
 *    before a picture, and every measure above holds; in snow there are none.
 * 7. **The shader**, for the fireworks and for the ferris wheel's fire, declares all it uses.
 *
 * Control first: the same measures, with the camera turned about, moved to the
 * side, and moved behind the picture, must each find fault.
 */
import { installHeadlessDom } from './headless-dom.mjs';
import { Color, type InstancedBufferAttribute, type InstancedMesh, type Intersection, type Mesh, type PerspectiveCamera, Ray, Raycaster, type ShaderMaterial, Sphere, SRGBColorSpace, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { Player } from '../src/entities/Player.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } from '../src/world/entrance/layout.ts';
import { PARK_SEED } from '../src/world/parkManifest.ts';
import { KEEB_KERB_LOOK, QUARTERS } from '../src/minigames/keebKerb/look.ts';
import { drawPicture, KEEB_FILL } from '../src/world/fireworks/pictures.ts';
import { buildSparkMesh } from '../src/art/effects/flyingSparks.ts';
import { BY_DAY } from '../src/world/fireworks/FireworksShow.ts';
import { buildSparks, FORMED } from '../src/world/fireworks/sparks.ts';
import { PICTURES, pictureShotAt, SET_PIECES, SHELLS, SHOTS } from '../src/world/fireworks/programme.ts';

/** How long a picture must be there to be seen, seconds. */
const SEEN_FOR = 1.5;
/** How far a spark may be from its place in the drawing for the picture to be read; and at its best moment. Metres, of a picture some forty across. */
const OFF = 0.75;
const OFF_AT_BEST = 0.1;
/** Less than this in a tenth of a second, metres, is standing still. */
const STILL = 0.01;
/** Sparks this close to the edge, as a share of half the screen, are as good as out of it. */
const EDGE = 0.97;
/** How square to the camera: the cosine of the furthest it may be turned. */
const SQUARE = 0.97;
/** The End show button's corner, CSS px off the top right, with a little room round it. */
const BUTTON = { width: 200, height: 106 };
const SCREENS = [
  { name: 'phone, upright', width: 390, height: 844 },
  { name: 'phone, sideways', width: 844, height: 390 },
  { name: 'wide', width: 1440, height: 900 },
] as const;

const problems = new Map<string, number>();
interface Edges { left: number; right: number; top: number; bottom: number }
const fail = (why: string): void => void problems.set(why, (problems.get(why) ?? 0) + 1);
const say = (line: string): void => void process.stdout.write(`${line}\n`);

// ------------------------------------------------------------------ the button
installHeadlessDom();
const { ScreenControls } = await import('../src/ui/ScreenControls.ts');
interface Stub { className: string; textContent: string; hidden?: boolean; children: Stub[]; attributes: Record<string, string> }

const { world, scene } = quietly(() => buildHeadlessPark());
const { physics, fireworks: show } = world;
if (!show) {
  process.stderr.write(`check:fireworks: park ${PARK_SEED} has no picnic area: nothing seen, nothing asserted\n`);
  process.exit(1);
}

{
  const container = document.createElement('div');
  const controls = new ScreenControls(container as never, { mouseInUse: true } as never);
  const button = (container as unknown as Stub).children.find((child) => child.className.includes('ride-end'));
  const says = (): string => {
    if (!button || button.hidden) return 'nothing';
    const seen = button.children.find((child) => child.className === 'screen-label')?.textContent ?? '';
    return seen === button.attributes['aria-label'] ? seen : `${seen}, spoken as ${button.attributes['aria-label']}`;
  };
  const expect = (when: string, words: string): void => {
    if (says() !== words) fail(`${when} the button says ${says()}, not ${words}`);
  };
  const ride = world.balloon;
  if (!ride) fail(`park ${PARK_SEED} has no balloon to try the button on`);
  expect('off every ride', 'nothing');
  controls.setRideEnd(ride, false);
  expect('on the balloon', 'End ride');
  controls.setRideEnd(show, false);
  expect('at the fireworks', 'End show');
  controls.setRideEnd(null, false);
  expect('after them', 'nothing');
  controls.setRideEnd(ride, false);
  expect('on the balloon again', 'End ride');
  controls.setRideEnd(null, true);
  expect('in a game behind the curtain', 'End ride');
}

// ------------------------------------------------------------------ the show
const camera = new IsoCamera();
const player = quietly(() => new Player(physics, camera, new Vector3(ENTRANCE_PLAYER_X, 0, ENTRANCE_PLAYER_Z)));
scene.add(player.group);
world.attachPlayer(player as never);
// She comes on the cat bus: off it first.
if (player.riding) player.letGo();
const day = world.dayNight;
const input = { moveX: 0, moveY: 0, moveAmount: 0, manualMoveActive: false, isDown: () => false, justPressed: () => false, setMouseCaptureActive() {}, setNavigationMove() {}, setNavigationSprint() {} };
/** The park runs for `seconds`, as the game runs it. */
let elapsed = 1000;
function run(seconds: number): void {
  const dt = 1 / 30;
  for (let t = 0; t < seconds - 1e-6; t += dt) {
    elapsed += dt;
    const context = { dt, elapsed, frame: Math.round(elapsed / dt), input, playerPosition: player.position, cameraForward: camera.forward };
    quietly(() => {
      player.update(context as never);
      world.update(context as never);
    });
    physics.step(dt);
  }
}
const weatherIs = (kind: 'clear' | 'rainy' | 'snowy'): void => {
  Object.assign(world.weather, { held: kind });
  // Eight seconds to change, and rain is gone before snow comes.
  run(kind === 'snowy' ? 17 : 9);
};

// ------------------------------------------------------------------ by day, and the clock
for (const hour of [8, 12, 17.7, 18.5]) {
  day.setTimeOfDay(hour / 24);
  if (!world.boardStallRide('fireworks')) fail('/fireworks by day did nothing at all');
  run(0.1);
  if (show.isRiding || show.showing) fail(`at ${hour} o'clock, by day, the show started`);
  if (show.saying !== BY_DAY) fail(`at ${hour} o'clock she was told ${show.saying ?? 'nothing'}, not "${BY_DAY}"`);
  if (!(day.timeOfDay > hour / 24)) fail(`at ${hour} o'clock, refused, the clock stopped`);
  run(5);
  if (show.saying !== null) fail('what the sign says by day is never taken away');
}
for (const [when, hour, leaves] of [['at nightfall, stopped early', 19, true], ['at ten, to its end', 22, false], ['just before dawn, to its end', 5.6, false]] as const) {
  day.setTimeOfDay(hour / 24);
  if (!world.boardStallRide('fireworks') || !show.isRiding) {
    fail(`${when}: it is night and the show did not start`);
    continue;
  }
  const pressed = [day.dayCount, day.timeOfDay].join(' ');
  const falls = world.weather.time;
  run(3);
  if (!(world.weather.time > falls + 2)) fail(`${when}: the weather stood still too`);
  if (leaves) show.endRide();
  else {
    show.skipTo(Infinity);
    run(1 / 30);
  }
  if (show.isRiding || show.showing) fail(`${when}: it did not end`);
  if ([day.dayCount, day.timeOfDay].join(' ') !== pressed) fail(`${when}: the clock went from ${pressed} to ${day.dayCount} ${day.timeOfDay}`);
  const after = day.timeOfDay;
  run(1);
  if (!(day.timeOfDay > after && day.timeOfDay < after + 0.01)) fail(`${when}: afterwards the clock went from ${after} to ${day.timeOfDay} in a second`);
}
day.setTimeOfDay(22 / 24);
if (!world.boardStallRide('fireworks') || !show.isRiding) fail('/fireworks did not start the show');
scene.updateMatrixWorld(true);
physics.step(1 / 60);

const mesh = show.stage.getObjectByName('fireworks:sparks') as Mesh;
mesh.updateMatrixWorld(true);
const column = (name: string): InstancedBufferAttribute => mesh.geometry.getAttribute(name) as InstancedBufferAttribute;
const [origin, velocity, life, piece] = [column('aOrigin'), column('aVelocity'), column('aLife'), column('aPiece')];
const uniforms = (mesh.material as unknown as { uniforms: Record<string, { value: Vector3 }> }).uniforms;

/** Where spark `i` is `t` seconds after it lit, in the area's own frame, as `flyingSparks.ts` flies it: the middle of its wheel, if it is on one. */
function flown(i: number, t: number, into = new Vector3()): Vector3 {
  const k = life.getZ(i);
  const e = (1 - Math.exp(-k * t)) / k;
  into.fromBufferAttribute(origin, i).addScaledVector(_v.fromBufferAttribute(velocity, i), e);
  into.y -= (life.getW(i) * (t - e)) / k;
  return into.addScaledVector(uniforms['uWind']!.value, (t - e) * piece.getW(i));
}

/** What of the park has nothing solid to it, but would be seen: treetops. */
const leaves = world.scenery.foliageOccluders.map(({ x, z, centreY, radius }) => new Sphere(new Vector3(x, centreY, z), radius));

const _v = new Vector3();
interface Seen { readonly at: Vector3; readonly drawn: { readonly x: number; readonly y: number } }

/** Every spark of the picture that opens at `at`, `t` seconds later. `dark`: how many are not alight. */
function sparksAt(kind: (typeof PICTURES)[number], at: number, t: number): { sparks: Seen[]; dark: number } {
  const points = drawPicture(kind).points;
  const sparks: Seen[] = [];
  let dark = 0;
  for (let i = 0; i < life.count; i += 1) {
    if (piece.getX(i) === 0 || Math.abs(life.getX(i) - at) > 1e-3) continue;
    const drawn = points[sparks.length];
    if (!drawn) break;
    // As the shader has it: nearly full by here, and going out from there.
    if (t < 0.55 || t > piece.getX(i) + 0.2) dark += 1;
    sparks.push({ at: flown(i, t).applyMatrix4(mesh.matrixWorld), drawn });
  }
  if (sparks.length !== points.length) fail(`${kind}: ${sparks.length} sparks fly for a drawing of ${points.length}`);
  return { sparks, dark };
}

/** How far the sparks are from the drawing, metres, wherever it has got to and however big it has grown: the ones furthest out but for one in twenty. */
function offDrawing(sparks: readonly Seen[], size: number): { off: number; grown: number } {
  const mean = (of: (spark: Seen) => number): number => sparks.reduce((sum, spark) => sum + of(spark), 0) / sparks.length;
  const middle = sparks.reduce((sum, { at }) => sum.add(at), new Vector3()).divideScalar(sparks.length);
  const [mx, my] = [mean(({ drawn }) => drawn.x), mean(({ drawn }) => drawn.y)];
  // Least squares on both at once: a drawing may slope, as the train does.
  const sums = planeOf(sparks);
  const [xx, yy, xy] = [mean(({ drawn }) => (drawn.x - mx) ** 2), mean(({ drawn }) => (drawn.y - my) ** 2), mean(({ drawn }) => (drawn.x - mx) * (drawn.y - my))].map((one) => one * sparks.length) as [number, number, number];
  const whole = xx * yy - xy * xy;
  const right = sums.right.clone().multiplyScalar(yy / whole).addScaledVector(sums.up, -xy / whole);
  const up = sums.up.clone().multiplyScalar(xx / whole).addScaledVector(sums.right, -xy / whole);
  const grown = (right.length() + up.length()) / 2;
  right.normalize();
  up.normalize();
  const off = sparks
    .map(({ at, drawn }) => at.clone().sub(middle).addScaledVector(right, (mx - drawn.x) * grown).addScaledVector(up, (my - drawn.y) * grown).length())
    .sort((a, b) => a - b);
  return { off: off[Math.floor(off.length * 0.95)]!, grown: grown / size };
}

/** Every umbrella there is up now, cloths first. */
function umbrellas(): InstancedMesh[] {
  return ['umbrella-cloth', 'umbrella-rainbow', 'umbrella-sticks'].map((name) => scene.getObjectByName(name) as InstancedMesh).filter((mesh) => {
    if (!mesh) throw new Error('check:fireworks: no umbrellas in this park');
    mesh.computeBoundingSphere();
    return mesh.visible && mesh.count > 0;
  });
}

/** What is wrong with the picture as `eye` has it, or nothing. */
function wrongWith(sparks: readonly Seen[], eye: PerspectiveCamera, screen: { readonly width: number; readonly height: number }): string[] {
  const wrong = new Set<string>();
  eye.updateMatrixWorld(true);
  const from = eye.getWorldPosition(new Vector3());
  const ahead = eye.getWorldDirection(new Vector3());
  let leftToRight = 0;
  let downToUp = 0;
  const middle = sparks.reduce((sum, { at }) => sum.add(at), new Vector3()).divideScalar(sparks.length);
  const flat = middle.clone().project(eye);
  sparks.forEach(({ at, drawn }, i) => {
    if (at.clone().sub(from).dot(ahead) <= 0) return void wrong.add('it is behind the camera');
    const p = at.clone().project(eye);
    if (Math.abs(p.x) > EDGE || Math.abs(p.y) > EDGE) wrong.add('part of it is out of the frame');
    if (((1 - p.x) / 2) * screen.width < BUTTON.width && ((1 - p.y) / 2) * screen.height < BUTTON.height) wrong.add('part of it is behind the button');
    leftToRight += (p.x - flat.x) * drawn.x;
    downToUp += (p.y - flat.y) * drawn.y; // flat-ok: places on the screen
    if (i % 5 !== 0) return;
    const way = at.clone().sub(from);
    const reach = way.length();
    way.divideScalar(reach);
    const hit = physics.world.castRay(new physics.R.Ray(from, way), reach, true, physics.R.QueryFilterFlags.EXCLUDE_SENSORS);
    if (hit) wrong.add(`${physics.infoOf(hit.collider)?.what ?? 'something'} stands before it`);
    const ray = new Ray(from, way);
    const met = new Vector3();
    if (leaves.some((leaf) => ray.intersectSphere(leaf, met) && met.distanceTo(from) < reach)) wrong.add('a tree stands before it');
  });
  const caster = new Raycaster();
  if (umbrellas().some((mesh) => sparks.some(({ at }, i) => {
    if (i % 5 !== 0) return false;
    caster.set(from, at.clone().sub(from).normalize());
    const met: Intersection[] = [];
    mesh.raycast(caster, met);
    return met.length > 0;
  }))) wrong.add('an umbrella is before it');
  if (leftToRight <= 0) wrong.add('it is back to front');
  if (downToUp <= 0) wrong.add('it is upside down');
  // Its own plane, off its two furthest-apart directions.
  const { right, up } = planeOf(sparks);
  const square = Math.abs(right.cross(up).normalize().dot(from.clone().sub(middle).normalize()));
  if (!(square > SQUARE)) wrong.add(`it is turned ${((Math.acos(Math.min(1, square)) * 180) / Math.PI).toFixed(0)} degrees from the camera`);
  return [...wrong];
}

/** The way a flat drawing lies, from where its sparks have got to: least squares on the drawing's own x and y. */
function planeOf(sparks: readonly Seen[]): { right: Vector3; up: Vector3 } {
  const mean = new Vector3();
  let mx = 0;
  let my = 0;
  for (const { at, drawn } of sparks) {
    mean.add(at);
    mx += drawn.x;
    my += drawn.y;
  }
  mean.divideScalar(sparks.length);
  const right = new Vector3();
  const up = new Vector3();
  for (const { at, drawn } of sparks) {
    const off = at.clone().sub(mean);
    right.addScaledVector(off, drawn.x - mx / sparks.length);
    up.addScaledVector(off, drawn.y - my / sparks.length);
  }
  return { right, up };
}

/** `source` as the graphics card gets it, with `PERIOD` defined or not, and its comments out. */
function compiled(source: string, period: boolean): string {
  const taken: boolean[] = [];
  const lines: string[] = [];
  for (const line of source.replace(/\/\/.*$/gm, '').split('\n')) {
    const word = line.trim();
    if (word === '#ifdef PERIOD') taken.push(period);
    else if (word === '#ifndef PERIOD') taken.push(!period);
    else if (word === '#else') taken.push(!taken.pop());
    else if (word === '#endif') taken.pop();
    else if (taken.every(Boolean)) lines.push(line);
  }
  return lines.join('\n');
}

// Keeb-Kerb is filled with his own four colours, each in its own quarter and enough of it to be seen.
{
  const hue = (colour: number): number => new Color(colour).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace).h * 360;
  const apart = (a: number, b: number): number => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  const filled = drawPicture('keeb').points.filter((point) => point.dot === KEEB_FILL);
  const quarters = QUARTERS.map((_, i) => filled.filter((point) => apart(hue(point.colour), hue(KEEB_KERB_LOOK.quarters[i]!)) < 4));
  if (quarters.reduce((sum, one) => sum + one.length, 0) !== filled.length) fail(`keeb: some of his ${filled.length} filling dots are in none of his own colours`);
  const [topLeft, topRight, bottomRight, bottomLeft] = quarters.map((points) => ({
    left: Math.min(...points.map((point) => point.x)),
    right: Math.max(...points.map((point) => point.x)),
    top: Math.max(...points.map((point) => point.y)),
    bottom: Math.min(...points.map((point) => point.y)),
  })) as [Edges, Edges, Edges, Edges];
  for (const [i, points] of quarters.entries()) if (points.length < 20) fail(`keeb: only ${points.length} dots of his ${QUARTERS[i]} quarter show`);
  if (!(topLeft.right < topRight.left && bottomLeft.right < bottomRight.left && topLeft.bottom > bottomLeft.top && topRight.bottom > bottomRight.top)) fail('keeb: his quarters are not each in its own place');
  say(`keeb: ${quarters.map((points, i) => `${points.length} dots ${QUARTERS[i]}`).join(', ')}`);
}

for (const weather of ['clear', 'rainy'] as const) for (const kind of PICTURES) {
  if (kind === PICTURES[0]) {
    show.skipTo(0);
    weatherIs(weather);
    const [crowds, hers] = ['umbrella-cloth', 'umbrella-rainbow'].map((name) => umbrellas().find((mesh) => mesh.name === name)?.count ?? 0) as [number, number];
    if (weather === 'clear' && crowds + hers > 0) fail(`${crowds + hers} umbrellas are up in the dry`);
    if (weather === 'rainy' && (hers !== 1 || crowds < 8 || crowds !== show.holders.length)) fail(`in the rain she has ${hers} umbrella and the crowd ${crowds}`);
    if (weather === 'rainy' && !(world.weather.mix.rain > 0.99)) fail(`the show stops the rain: ${world.weather.mix.rain}`);
    say(`${weather}: ${hers} umbrella for her and ${crowds} for the crowd`);
  }
  const piece = SET_PIECES.find((one) => one.kind === kind);
  const shotAt = pictureShotAt(kind);
  if (!piece || shotAt === null) {
    fail(`${kind}: no shot shows it`);
    continue;
  }
  const shotEnds = shotAt + SHOTS[piece.shot]!.seconds;
  const drawing = drawPicture(kind);
  let clearFor = Infinity;
  let grew = '';
  for (const screen of SCREENS) {
    show.resize(screen.width, screen.height);
    let clear = 0;
    const step = 0.05;
    for (let t = 0; piece.at + t < shotEnds; t += step) {
      show.skipTo(piece.at + t);
      const { sparks, dark } = sparksAt(kind, piece.at, t);
      if (sparks.length === 0) break;
      const best = Math.abs(t - FORMED) < step / 2;
      if (dark > sparks.length * 0.05 && !best) continue;
      const wrong = wrongWith(sparks, show.camera, screen);
      const { off, grown } = offDrawing(sparks, piece.size);
      if (off > OFF) wrong.push(`its sparks are ${off.toFixed(2)} m from their places`);
      if (wrong.length === 0) clear += step;
      if (!best) continue;
      for (const why of wrong) fail(`${kind}, ${screen.name}, at its best moment: ${why}`);
      if (off > OFF_AT_BEST || Math.abs(grown - 1) > 0.05) fail(`${kind}: at its best moment its sparks are ${off.toFixed(2)} m from their places and it is ${grown.toFixed(2)} of its size`);
      grew = `${off.toFixed(2)} m off`;
    }
    clearFor = Math.min(clearFor, clear);
    if (!(clear >= SEEN_FOR)) fail(`${kind}, ${screen.name}: to be read for ${clear.toFixed(2)} s, not ${SEEN_FOR}`);
  }
  const beside = SHELLS.filter((shell) => shell.kind !== kind && shell.at > piece.at - 1 && shell.at < piece.at + 3.5);
  if (beside.length > 0) fail(`${kind}: ${beside.length} other shells burst beside it`);

  // The control: the same measures of a camera that has it wrong.
  const screen = SCREENS[1];
  show.resize(screen.width, screen.height);
  show.skipTo(piece.at + FORMED);
  const { sparks } = sparksAt(kind, piece.at, FORMED);
  const middle = sparks.reduce((sum, { at }) => sum.add(at), new Vector3()).divideScalar(Math.max(1, sparks.length));
  const from = show.camera.position.clone();
  const tryFrom = (what: string, put: (eye: PerspectiveCamera) => void, finds: string): void => {
    const eye = show.camera.clone();
    put(eye);
    if (!wrongWith(sparks, eye, screen).some((wrong) => wrong.includes(finds))) fail(`control: ${kind} seen ${what} was not found to be "${finds}"`);
  };
  tryFrom('with its back turned', (eye) => eye.lookAt(from.clone().multiplyScalar(2).sub(middle)), 'behind the camera');
  tryFrom('from behind', (eye) => (eye.position.copy(middle).multiplyScalar(2).sub(from), eye.lookAt(middle)), 'back to front');
  tryFrom('from the side', (eye) => (eye.position.copy(middle).addScaledVector(uniforms['uRight']!.value.clone().transformDirection(mesh.matrixWorld), 70), eye.lookAt(middle)), 'degrees from the camera');
  tryFrom('too close', (eye) => eye.position.lerp(middle, 0.7), 'out of the frame');
  say(`${kind}, ${weather}: ${drawing.points.length} points, opens ${piece.at.toFixed(1)} s in, to be read for ${clearFor.toFixed(2)} s, ${grew} at its best`);
}

/**
 * **Everything in the pictures falls, always** (Jim, 29 Dec 2026: *"never not
 * under gravity"*): each spark's way bends down between any two frames of its
 * life, and none stays where it is for a fifth of a second. A wheel's middle is
 * held to it; its rim goes round, on its own jets.
 */
function falls(what: string, sparks: { readonly count: number; readonly bornAt: (i: number) => number; readonly lasts: (i: number) => number; readonly at: (i: number, t: number, into: Vector3) => Vector3 }): void {
  const frame = 1 / 60;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (const { kind, at } of SET_PIECES) {
    let seen = 0;
    let unbent = 0;
    let still = 0;
    for (let i = 0; i < sparks.count; i += 1) {
      const since = sparks.bornAt(i) - at;
      if (since < -1e-3 || since > 3) continue;
      seen += 1;
      let bends = true;
      let moves = true;
      sparks.at(i, 0, a);
      sparks.at(i, frame, b);
      for (let t = 2 * frame; t < sparks.lasts(i); t += frame) {
        sparks.at(i, t, c);
        if (c.y - 2 * b.y + a.y > -1e-6) bends = false;
        a.copy(b);
        b.copy(c);
      }
      // A fifth of a second, not two frames: at the very top of its way a falling spark is slow, but never for that long.
      for (let t = 0.2; t < sparks.lasts(i); t += frame) {
        sparks.at(i, t - 0.2, a);
        sparks.at(i, t - 0.1, b);
        sparks.at(i, t, c);
        if (c.distanceTo(b) < STILL && b.distanceTo(a) < STILL) moves = false;
      }
      if (!bends) unbent += 1;
      if (!moves) still += 1;
    }
    if (seen < 100) fail(`the ${kind}${what}: only ${seen} sparks to look at`);
    if (unbent > 0) fail(`the ${kind}${what}: ${unbent} of its ${seen} sparks are not falling all the time`);
    if (still > 0) fail(`the ${kind}${what}: ${still} of its ${seen} sparks stand still in the air`);
  }
}
/** The pictures' sparks, their wheels' and their funnel's are the ones the wind has: other shells' are not looked at. */
falls('', { count: life.count, bornAt: (i) => (piece.getW(i) > 0 ? life.getX(i) : -1), lasts: (i) => life.getY(i), at: flown });

show.skipTo(0);
weatherIs('snowy');
if (!show.showing || !(world.weather.mix.snow > 0.99)) fail(`the show does not go on in the snow (${world.weather.mix.snow} of it)`);
if (umbrellas().length > 0) fail('umbrellas are up in the snow');

// Asked for less motion: the same, slower. The wheels are held as they are.
{
  const calm = buildSparks(SHELLS, true).mesh;
  const { uRight, uUp, uTurn } = (calm.material as unknown as { uniforms: Record<string, { value: Vector3 & number }> }).uniforms;
  const [from, thrown, lives, pieces] = ['aOrigin', 'aVelocity', 'aLife', 'aPiece'].map((name) => calm.geometry.getAttribute(name) as InstancedBufferAttribute) as [InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute];
  falls(', gently', {
    count: lives.count,
    bornAt: (i) => (pieces.getW(i) > 0 ? lives.getX(i) : -1),
    lasts: (i) => lives.getY(i),
    at: (i, t, into) => {
      const k = lives.getZ(i);
      const e = (1 - Math.exp(-k * t)) / k;
      into.fromBufferAttribute(from, i).addScaledVector(_v.fromBufferAttribute(thrown, i), e);
      into.y -= (lives.getW(i) * (t - e)) / k;
      return into.addScaledVector(uniforms['uWind']!.value, (t - e) * pieces.getW(i));
    },
  });
  const turns = uniforms['uTurn']!.value as unknown as number;
  if (!(uTurn!.value > 0 && uTurn!.value < turns / 2)) fail(`with less motion asked for, the train's wheels come to ${uTurn!.value} radians a second, against ${turns}`);
  if (Math.abs(uRight!.value.length() - 1) > 1e-6 || Math.abs(uUp!.value.length() - 1) > 1e-6) fail("with less motion asked for, the train's wheels are not held as they are");
}

// The wheel's rocket fire is the same shader, with its own parts: whatever either uses, it must declare, or nothing of it is drawn.
for (const [whose, sparks] of [['the fireworks', undefined], ["the wheel's fire", { period: 1, cover: 1 }]] as const) {
  const { vertexShader } = buildSparkMesh([], 'check', sparks).mesh.material as ShaderMaterial;
  const code = compiled(vertexShader, sparks !== undefined);
  const declared = new Set([...code.matchAll(/(?:uniform|attribute)\s+\w+\s+(\w+)/g)].map((found) => found[1]));
  const missing = new Set([...code.matchAll(/\b[au][A-Z]\w*/g)].map((found) => found[0]).filter((name) => !declared.has(name)));
  if (declared.size === 0 || missing.size > 0) fail(`${whose}: the shader uses ${[...missing].join(', ') || 'nothing'} without declaring it`);
}

say(`${life.count} sparks in the show, one draw; park ${PARK_SEED}`);
process.stderr.write('check:fireworks: headless, so what the shader makes of the sparks (their brightness on the screen) is not seen here\n');
if (problems.size > 0) {
  for (const [why, times] of problems) process.stderr.write(`FAIL: ${why}${times > 1 ? ` (${times} times)` : ''}\n`);
  process.exit(1);
}
say('check:fireworks: the button and all three pictures are right');
process.exit(0);
