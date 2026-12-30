/**
 * **Every hidden baby snake gets a clear, big close-up when it is found**
 * (#1071). Jim: *"on finding baby snakes, make the camera zoom right into show
 * them up close"*.
 *
 *   pnpm run check:baby-closeup
 *
 * The hall is one room, the same in every park, so its five babies are all
 * there are. Each is found by its own chip, on three screens, and measured on
 * the frame a child sees, from the drawn snake's own vertices:
 *
 * - nothing drawn stands in front of its head and neck;
 * - it is big in the picture, and all of it is in the picture;
 * - the words over it are in the picture, and not over it;
 * - the camera is home, at the zoom it had, in about three seconds; she can be
 *   shoved about meanwhile and it still plays; a skip brings it home at once,
 *   but a second tap of the very press that found it does not.
 *
 * Proved red (25 Dec 2026): `BABY_CLOSEUP_BREAK=block` hangs a board in front
 * of the settled lens (15 of 15 faces "80 points behind deliberate-board");
 * `=sunk` leaves the babies down in their hiding places (the first "5 points
 * behind rp-log-knothole").
 */
import './headless-canvas.mjs';
import { Box3, BoxGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Object3D, Raycaster, Sprite, Vector3 } from 'three';
import { quietly } from './park-harness.mts';
import { Physics } from '../src/physics/Physics.ts';
import type { InteriorControls } from '../src/world/building/Building.ts';
import { ReptileHouse } from '../src/world/reptileHouse/ReptileHouse.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { Player } from '../src/entities/Player.ts';
import { createBabySnake } from '../src/art/models/babySnake.ts';
import { BABY_SNAKE_HEIGHT, BABY_SNAKE_RADIUS } from '../src/world/reptileHouse/babyCloseup.ts';
import { saveFlags } from '../src/state/flags.ts';
import { HIDDEN_BABY_COUNT } from '../src/state/secrets.ts';
import { PRIMARY_ACTION, type InteractZone } from '../src/world/interact.ts';
import { REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z } from '../src/world/reptileHouse/layout.ts';
import type { FrameContext } from '../src/core/types.ts';
import { creatures } from './lib/lateModels.mts';

/** The snake's height, or its width, is at least this much of the picture's. */
const BIG = 0.4;
const SECONDS: readonly [number, number] = [2.6, 3.8];
const STEP = 1 / 60;

const VIEWPORTS: readonly (readonly [string, number, number])[] = [
  ['computer 1280x800', 1280, 800],
  ['phone upright 390x844', 390, 844],
  ['phone on its side 844x390', 844, 390],
];
const breakMode = process.env['BABY_CLOSEUP_BREAK'];

let failures = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
};

const physics = new Physics();
const camera = new IsoCamera();
const controls: InteriorControls = { cancelWalk: () => {}, iris: (midpoint) => midpoint(), flash: () => {}, snapCamera: () => {}, openShop: () => {} };
const house = quietly(() => new ReptileHouse(physics, controls, { plot: null, anchorPlots: null, camera, nightFactor: () => 0 }));
const player = quietly(() => new Player(physics, camera, new Vector3(REPTILE_HOUSE_ORIGIN_X, 0, REPTILE_HOUSE_ORIGIN_Z + 10)));
house.attachPlayer(player);

const input = { manualMoveActive: false, moveAmount: 0, justPressed: (): boolean => false };
let elapsed = 0;
/** One frame, as `Game.tick` wires it. */
function frame(): void {
  elapsed += STEP;
  const ctx = { dt: STEP, elapsed, playerPosition: player.position, frame: 1, input, cameraForward: camera.forward } as unknown as FrameContext;
  const claim = house.exhibitCamera.apply(camera);
  if (claim) camera.setFocusOverride(claim);
  else camera.clearFocusOverride();
  camera.update(ctx, player.position, player.velocity);
  house.update(ctx);
}

const isGlass = (mesh: Mesh): boolean => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).every((m) => !m.visible || (m.transparent && m.opacity < 0.5));
/** Everything drawn in the hall, and her, but `not` and glass. */
function drawnBut(not: Object3D): Mesh[] {
  const out: Mesh[] = [];
  for (const root of [house.hallRoot, player.group]) {
    root.updateWorldMatrix(true, true);
    root.traverseVisible((child) => {
      if (!(child instanceof Mesh) || isGlass(child)) return;
      for (let at: Object3D | null = child; at; at = at.parent) if (at === not) return;
      out.push(child);
    });
  }
  return out;
}

/** Up to `most` of the vertices drawn under `root`, in the world. */
function vertices(root: Object3D, most: number): Vector3[] {
  const all: Vector3[] = [];
  root.updateWorldMatrix(true, true);
  root.traverseVisible((child) => {
    if (!(child instanceof Mesh) || child.name.endsWith(':outline')) return;
    const at = child.geometry.getAttribute('position');
    const place = new Matrix4();
    for (let copy = 0; copy < (child instanceof InstancedMesh ? child.count : 1); copy += 1) {
      place.copy(child.matrixWorld);
      if (child instanceof InstancedMesh) place.multiply(new Matrix4().fromArray(child.instanceMatrix.array, copy * 16));
      for (let i = 0; i < at.count; i += 1) all.push(new Vector3().fromBufferAttribute(at, i).applyMatrix4(place));
    }
  });
  const every = Math.max(1, Math.floor(all.length / most));
  return all.filter((_, i) => i % every === 0);
}

const ray = new Raycaster();
function hiddenBy(target: Vector3, meshes: Mesh[]): string | null {
  const eye = camera.camera.position;
  const toward = target.clone().sub(eye);
  const length = toward.length();
  ray.set(eye, toward.normalize());
  ray.far = length - 0.01;
  const hit = ray.intersectObjects(meshes, false)[0];
  return hit ? hit.object.name || hit.object.parent?.name || '(unnamed)' : null;
}

function zoneOf(index: number): InteractZone {
  const zones = house.interactZones();
  const own = zones.find((zone) => zone.id === `reptile:baby:${index}`);
  if (own) return own;
  const id = index === 3 ? 'reptile:tortoiseGarden' : 'reptile:frogJar';
  const zone = zones.find((each) => each.id === id);
  if (!zone) throw new Error(`no zone for baby ${index}`);
  return zone;
}

/** Stands her where baby `index` is found, not yet found, and presses its chip. */
function find(index: number): void {
  saveFlags.hydrate({ reptileBabiesFound: [0, 1, 2, 3, 4].filter((each) => each !== index) });
  const zone = zoneOf(index);
  house.requestEnter({ x: zone.standX - REPTILE_HOUSE_ORIGIN_X, z: zone.standZ - REPTILE_HOUSE_ORIGIN_Z, facing: 0 });
  for (let i = 0; i < 70; i += 1) frame();
  camera.snapTo(player.position.clone().setY(player.position.y + 1.25));
  for (let i = 0; i < 30; i += 1) frame();
  const action = zoneOf(index).actions?.().find((each) => each.id === PRIMARY_ACTION);
  if (!action) throw new Error(`no chip for baby ${index}`);
  action.run();
}

// In through the door: the hall has no zones while she is out of it.
house.requestEnter({ x: 0, z: 10, facing: 0 });
for (let i = 0; i < 70; i += 1) frame();

const closeup = house.babyCloseup;
/** Runs to the end of the close-up; the seconds it took. */
function playOut(from = 0): number {
  let frames = from;
  while (closeup.active && frames < 900) {
    frame();
    frames += 1;
  }
  return frames * STEP;
}

let bubble: Sprite | null = null;
house.hallRoot.traverse((child) => {
  if (child instanceof Sprite && child.name === 'speech-bubble') bubble ??= child;
});
if (!bubble) throw new Error('no speech bubble in the hall');
const words: Sprite = bubble;

if (breakMode) process.stderr.write(`  · BABY_CLOSEUP_BREAK=${breakMode}: this run must go red\n`);
console.log(`check:baby-closeup — ${HIDDEN_BABY_COUNT} babies on ${VIEWPORTS.length} screens`);
for (const [label, width, height] of VIEWPORTS) {
  camera.resize(width, height);
  console.log(`\n${label}:`);
  for (let index = 0; index < HIDDEN_BABY_COUNT; index += 1) {
    find(index);
    const baby = closeup.baby;
    if (!baby) {
      say(false, `baby ${index}: found, and no close-up began`);
      continue;
    }
    const zoom = camera.targetZoom;
    let frames = 0;
    let board: Mesh | null = null;
    while (closeup.active && house.exhibitCamera.state !== 'hold' && frames < 600) {
      frame();
      frames += 1;
    }
    const shown = house.exhibitCamera.state === 'hold';
    for (let i = 0; shown && i < 45; i += 1, frames += 1) {
      if (breakMode === 'sunk') baby.out = 0;
      frame();
    }
    if (!shown) {
      say(false, `baby ${index}: no clear eye was found (${JSON.stringify(house.exhibitCamera.report?.blockers)})`);
      playOut();
      continue;
    }
    if (breakMode === 'sunk') baby.snake.root.position.copy(baby.hide);
    const lens = camera.camera;
    if (breakMode === 'block') {
      board = new Mesh(new BoxGeometry(0.3, 0.3, 0.01), new MeshBasicMaterial());
      board.name = 'deliberate-board';
      house.hallRoot.add(board);
      board.position.copy(house.hallRoot.worldToLocal(lens.position.clone().lerp(house.exhibitCamera.shot!.focus, 0.5)));
      board.lookAt(lens.position);
    }
    const others = drawnBut(baby.snake.root);
    const face = vertices(baby.snake.head, 80).map((point) => hiddenBy(point, others)).filter((name) => name !== null);
    say(face.length === 0, `baby ${index}: nothing in front of its face${face.length > 0 ? ` — ${face.length} points behind ${[...new Set(face)].join(', ')}` : ''}`);

    const box = new Box3();
    for (const point of vertices(baby.snake.root, 3000)) box.expandByPoint(point.project(lens));
    const span = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / 2; // flat-ok: screen space
    const inFrame = Math.max(-box.min.x, box.max.x, -box.min.y, box.max.y) < 1; // flat-ok: screen space
    say(span >= BIG && inFrame, `baby ${index}: it is ${(span * 100).toFixed(0)}% of the picture (at least ${BIG * 100}%), ${inFrame ? 'all in it' : 'NOT all in it'}`);

    const foot = words.getWorldPosition(new Vector3());
    const up = new Vector3().setFromMatrixColumn(lens.matrixWorld, 1);
    const top = foot.clone().addScaledVector(up, words.scale.y * (1 - words.center.y)).project(lens);
    const bottom = foot.addScaledVector(up, -words.scale.y * words.center.y).project(lens);
    say(top.y <= 1 && bottom.y >= box.max.y - 0.02, `baby ${index}: the words are at ${bottom.y.toFixed(2)}..${top.y.toFixed(2)} up the picture, over a snake that ends at ${box.max.y.toFixed(2)}`); // flat-ok: screen space

    if (board) house.hallRoot.remove(board);
    const seconds = playOut(frames);
    for (let i = 0; i < 2; i += 1) frame();
    say(seconds >= SECONDS[0] && seconds <= SECONDS[1] && Math.abs(camera.targetZoom - zoom) < 1e-6, `baby ${index}: home in ${seconds.toFixed(2)} s, zoom ${camera.targetZoom.toFixed(2)} (was ${zoom.toFixed(2)})`);
  }
}

{
  // The size the shot is framed by is the size it is drawn, reared right up.
  const drawn = createBabySnake(creatures(), 'mint');
  drawn.rise(1);
  for (let i = 0; i < 120; i += 1) drawn.update(STEP, 0);
  const size = new Box3();
  for (const point of vertices(drawn.root, 1e9)) size.expandByPoint(point);
  // Not forward: its nose is out over the coil there.
  const reach = Math.max(-size.min.x, size.max.x, -size.min.z);
  say(Math.abs(size.max.y - BABY_SNAKE_HEIGHT) < 0.04 && Math.abs(reach - BABY_SNAKE_RADIUS) < 0.03, `a baby is drawn ${size.max.y.toFixed(3)} m tall and ${reach.toFixed(3)} m round (framed as ${BABY_SNAKE_HEIGHT} and ${BABY_SNAKE_RADIUS})`); // flat-ok: the snake's own frame
}

console.log('\nskipping, and being shoved:');
find(1);
frame();
closeup.skip();
for (let i = 0; i < 40; i += 1) frame();
say(house.exhibitCamera.state !== 'out' && closeup.active, `a second tap one frame after the press does not skip it (${house.exhibitCamera.state})`);
closeup.skip();
const after = playOut();
say(after <= 0.6, `a press after that brings it home in ${after.toFixed(2)} s`);
say(player.group.visible, 'and she is drawn again');
find(1);
for (let i = 0; i < 60; i += 1) frame();
player.position.x += 0.6;
frame();
say(house.exhibitCamera.state === 'hold' || house.exhibitCamera.state === 'in', `shoved 0.6 m, it still plays (${house.exhibitCamera.state})`);
playOut();

if (failures > 0) {
  console.error(`\n✗ check:baby-closeup: ${failures} failed.`);
  process.exit(1);
}
console.log('\n✓ check:baby-closeup');
process.exit(0);
