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
 *    lit for three seconds of its own shot; and all that time every spark of it
 *    is in the frame and clear of the button, it is square to the camera, its
 *    right is the screen's right, and nothing in the park stands before it.
 * 3. **It has the sky to itself**: no other shell bursts while it hangs.
 * 4. **Asked for less motion**, the train stands still.
 * 5. **The shader**, for the fireworks and for the ferris wheel's fire, declares all it uses.
 *
 * Control first: the same measures, with the camera turned about, moved to the
 * side, and moved behind the picture, must each find fault.
 */
import { installHeadlessDom } from './headless-dom.mjs';
import { type InstancedBufferAttribute, type Mesh, type PerspectiveCamera, Ray, type ShaderMaterial, Sphere, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { Player } from '../src/entities/Player.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } from '../src/world/entrance/layout.ts';
import { PARK_SEED } from '../src/world/parkManifest.ts';
import { drawPicture } from '../src/world/fireworks/pictures.ts';
import { buildSparkMesh } from '../src/art/effects/flyingSparks.ts';
import { buildSparks } from '../src/world/fireworks/sparks.ts';
import { PICTURES, pictureShotAt, SET_PIECES, SHELLS, SHOTS } from '../src/world/fireworks/programme.ts';

/** How long a picture must be there to be seen, seconds. */
const SEEN_FOR = 3;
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
if (!world.boardStallRide('fireworks') || !show.isRiding) fail('/fireworks did not start the show');
scene.updateMatrixWorld(true);
physics.step(1 / 60);

const mesh = show.stage.getObjectByName('fireworks:sparks') as Mesh;
mesh.updateMatrixWorld(true);
const column = (name: string): InstancedBufferAttribute => mesh.geometry.getAttribute(name) as InstancedBufferAttribute;
const [origin, velocity, life, hang] = [column('aOrigin'), column('aVelocity'), column('aLife'), column('aHang')];
const uniforms = (mesh.material as unknown as { uniforms: Record<string, { value: Vector3 }> }).uniforms;

/** What of the park has nothing solid to it, but would be seen: treetops. */
const leaves = world.scenery.foliageOccluders.map(({ x, z, centreY, radius }) => new Sphere(new Vector3(x, centreY, z), radius));

interface Seen { readonly at: Vector3; readonly drawn: { readonly x: number; readonly y: number } }

/** Where every spark of the picture that opens at `at` is, `t` seconds later, as `flyingSparks.ts` flies it. */
function sparksAt(kind: (typeof PICTURES)[number], at: number, t: number): { sparks: Seen[]; dark: number } {
  const points = drawPicture(kind).points;
  const sparks: Seen[] = [];
  let dark = 0;
  let next = 0;
  for (let i = 0; i < life.count; i += 1) {
    if (hang.getX(i) === 0 || Math.abs(life.getX(i) - at) > 1e-3) continue;
    const drawn = points[next];
    next += 1;
    if (!drawn) break;
    // Alight from the moment it has flown out until it lets go (`burnt` in the shader).
    if (t < 0.7 || t > hang.getX(i)) dark += 1;
    const k = life.getZ(i);
    const e = (1 - Math.exp(-k * t)) / k;
    const place = new Vector3().fromBufferAttribute(origin, i).addScaledVector(new Vector3().fromBufferAttribute(velocity, i), e);
    place.addScaledVector(uniforms['uRight']!.value, hang.getY(i) * t);
    sparks.push({ at: place.applyMatrix4(mesh.matrixWorld), drawn });
  }
  if (next !== points.length) fail(`${kind}: ${next} sparks fly for a drawing of ${points.length}`);
  return { sparks, dark };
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

for (const kind of PICTURES) {
  const piece = SET_PIECES.find((one) => one.kind === kind);
  const shotAt = pictureShotAt(kind);
  if (!piece || shotAt === null) {
    fail(`${kind}: no shot shows it`);
    continue;
  }
  const shotEnds = shotAt + SHOTS[piece.shot]!.seconds;
  const drawing = drawPicture(kind);
  let clearFor = Infinity;
  for (const screen of SCREENS) {
    show.resize(screen.width, screen.height);
    let clear = 0;
    const step = 0.1;
    for (let t = 0; piece.at + t < shotEnds; t += step) {
      show.skipTo(piece.at + t);
      const { sparks, dark } = sparksAt(kind, piece.at, t);
      if (sparks.length === 0) break;
      if (dark > 0) continue;
      clear += step;
      for (const wrong of wrongWith(sparks, show.camera, screen)) fail(`${kind}, ${screen.name}: ${wrong}`);
    }
    clearFor = Math.min(clearFor, clear);
    if (!(clear >= SEEN_FOR)) fail(`${kind}, ${screen.name}: whole for ${clear.toFixed(1)} s of its shot, not ${SEEN_FOR}`);
  }
  const beside = SHELLS.filter((shell) => shell.kind !== kind && shell.at > piece.at - 1 && shell.at < piece.at + 0.7 + SEEN_FOR);
  if (beside.length > 0) fail(`${kind}: ${beside.length} other shells burst beside it`);

  // The control: the same measures of a camera that has it wrong.
  const screen = SCREENS[1];
  show.resize(screen.width, screen.height);
  show.skipTo(piece.at + 2);
  const { sparks } = sparksAt(kind, piece.at, 2);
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
  say(`${kind}: ${drawing.points.length} points, opens ${piece.at.toFixed(1)} s in, whole for ${clearFor.toFixed(1)} s`);
}

// Asked for less motion: the train stands still, its wheels still round.
{
  const calm = buildSparks(SHELLS, true).mesh;
  const held = calm.geometry.getAttribute('aHang') as InstancedBufferAttribute;
  const { uRight, uUp, uTurn } = (calm.material as unknown as { uniforms: Record<string, { value: Vector3 & number }> }).uniforms;
  let going = 0;
  for (let i = 0; i < held.count; i += 1) if (held.getY(i) !== 0) going += 1;
  if (going > 0 || uTurn!.value !== 0) fail(`with less motion asked for, ${going} sparks of the pictures still travel`);
  if (Math.abs(uRight!.value.length() - 1) > 1e-6 || Math.abs(uUp!.value.length() - 1) > 1e-6) fail("with less motion asked for, the train's wheels are not held as it is");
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
