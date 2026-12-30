import { modelBytes } from '../../core/modelFile';
import { Group, Mesh, Vector3, type MeshToonMaterial } from 'three';
import babySnakeUrl from '../assets/babySnake.glb?url';
import type { Expression } from '../style/faces';
import { createFaceLife } from '../style/faceLife';
import { readGlbParts } from '../style/glb';
import { addOutline, markShared, showMap, solid, toonMaterial } from '../style/materials';
import { reptileCreatureMesh, type ReptileCreatures } from './reptileCreaturesAssets';
import { snakeFaceTextures } from './snakeFace';
import { snakeStripes, type SnakeColourway } from './snake';

/**
 * **A baby snake to be seen up close** — the five who hide in the Reptile
 * House (Jim, 25 December 2026: *"on finding baby snakes, make the camera zoom
 * right into show them up close"*).
 *
 * They used to be `snake.ts`'s string of spheres, four of them: fine from the
 * park's camera, four balls in a row with the lens a metre away. This is a
 * modelled one (`art/sculta/baby_snake.sculta`, built by
 * `scripts/build-baby-snake.mts`): a coil with a tapering tail, and a neck that
 * rears up out of it. Its head is the one every snake in the park wears.
 *
 * `root` is on the ground under the coil, facing +Z. {@link BabySnake.rise}
 * is how far out of its coil it is: 0 folded down, head resting on top (how it
 * hides), 1 reared right up.
 */
export interface BabySnake {
  readonly root: Group;
  readonly head: Group;
  /** Advance its idle, its blink and whatever it is doing. */
  update(dt: number, elapsed: number): void;
  /** How far out of its coil it should be, 0 to 1; it gets there by itself. */
  rise(amount: number): void;
  /** The world point it turns to and looks at, or `null` to face the way it is stood. */
  lookAt(target: Readonly<Vector3> | null): void;
  /** Its hello: a look, a flick of the tongue, then a happy face and a wiggle. */
  greet(): void;
}

/** The head's scale on the kit's own: a baby's, big for its body. */
const HEAD_SCALE = 0.42;
/** Its neck folded down into the coil, as a share of its height. */
const FOLDED = 0.2;
const INK = 0.005;
/** Seconds a hello lasts, and when in it the tongue is out. */
const GREET_SECONDS = 2.5;
const FLICKS: readonly (readonly [number, number])[] = [
  [0.95, 1.12],
  [1.22, 1.42],
];
/** When the look turns into a happy wiggle. */
const HAPPY_FROM = 1.45;

let parts: ReturnType<typeof readGlbParts> | null = null;

function part(name: string): NonNullable<ReturnType<ReturnType<typeof readGlbParts>['get']>> {
  if (!parts) {
    parts = readGlbParts(modelBytes(babySnakeUrl));
    for (const each of parts.values()) markShared(each.geometry);
  }
  const found = parts.get(name);
  if (!found) throw new Error(`babySnake: babySnake.glb has no part '${name}'. Re-run scripts/build-baby-snake.mts.`);
  return found;
}

/** The middle of the neck's top, from its foot: where the chin sits. */
const CHIN = new Vector3(0, 0.19, 0.056);
const SCRATCH = new Vector3();

export function createBabySnake(creatures: ReptileCreatures, colourway: SnakeColourway): BabySnake {
  const { body, stripe } = snakeStripes(colourway);
  const root = new Group();
  root.name = `baby-snake.${colourway}`;
  // Turns to look at her; `root` stays however it was stood.
  const turner = new Group();
  root.add(turner);
  const skin = toonMaterial(body);
  const bands = toonMaterial(stripe);
  const piece = (name: string, material: MeshToonMaterial, outlined: boolean): Mesh => {
    const mesh = solid(new Mesh(part(name).geometry, material));
    mesh.name = `baby-snake-${name}`;
    if (outlined) addOutline(mesh, INK);
    return mesh;
  };
  const neck = new Group();
  neck.position.copy(part('neck').position);
  neck.add(piece('neck', skin, true), piece('neck_bands', bands, false));
  turner.add(piece('coil', skin, true), piece('coil_bands', bands, false), neck);

  const head = new Group();
  head.name = 'baby-snake.head';
  const headMesh = reptileCreatureMesh(creatures, 'rr-snake-head', { colour: body, outline: INK / HEAD_SCALE });
  headMesh.scale.setScalar(HEAD_SCALE);
  const faces = snakeFaceTextures();
  const headMaterial = headMesh.material as MeshToonMaterial;
  showMap(headMaterial, faces.neutral);
  const tongue = reptileCreatureMesh(creatures, 'rr-snake-tongue');
  tongue.visible = false;
  headMesh.add(tongue);
  head.add(headMesh);
  turner.add(head);
  const show = (expression: Expression): void => {
    showMap(headMaterial, expression === 'blink' ? faces.blink : expression === 'happy' ? faces.happy : faces.neutral);
  };
  const face = createFaceLife(show);

  let wanted = 0;
  let up = 0;
  let greeting = GREET_SECONDS;
  let target: Readonly<Vector3> | null = null;
  let yaw = 0;
  let pitch = 0;

  const update = (dt: number, elapsed: number): void => {
    up += (wanted - up) * (1 - Math.pow(2, -dt / 0.11));
    greeting = Math.min(GREET_SECONDS, greeting + dt);
    const hello = greeting < GREET_SECONDS;
    // The wiggle: in, side to side, and out, over the middle of the hello.
    const wiggle = hello ? Math.sin(Math.max(0, (greeting - HAPPY_FROM + 0.4) / (GREET_SECONDS - HAPPY_FROM + 0.4)) * Math.PI) : 0;
    const sway = Math.sin(elapsed * 1.3) * 0.06 * up + Math.sin(greeting * 9) * 0.3 * wiggle;

    let wantYaw = 0;
    let wantPitch = 0;
    if (target) {
      root.updateWorldMatrix(true, false);
      const local = root.worldToLocal(SCRATCH.copy(target));
      wantYaw = Math.atan2(local.x, local.z);
      const over = local.y - head.position.y; // flat-ok: both in the snake's own frame
      wantPitch = Math.max(-0.5, Math.min(0.35, -Math.atan2(over, Math.hypot(local.x, local.z))));
    }
    const ease = 1 - Math.pow(2, -dt / 0.12);
    yaw += Math.atan2(Math.sin(wantYaw - yaw), Math.cos(wantYaw - yaw)) * ease;
    pitch += (wantPitch - pitch) * ease;
    turner.rotation.y = yaw;

    neck.scale.set(1, FOLDED + (1 - FOLDED) * up, 1);
    neck.rotation.z = sway * 0.5;
    head.position.copy(CHIN).multiply(neck.scale).applyQuaternion(neck.quaternion).add(neck.position);
    // The head tips the other way from the neck, as a snake balances it.
    head.rotation.set(pitch, Math.sin(greeting * 9 + 0.8) * 0.12 * wiggle, -sway * 0.45);
    tongue.visible = hello ? FLICKS.some(([from, to]) => greeting >= from && greeting < to) : Math.sin(elapsed * 0.9 + head.id) > 0.995;
    face.update(dt, hello && greeting >= HAPPY_FROM ? 'happy' : 'neutral');
  };
  update(0, 0);

  return {
    root,
    head,
    update,
    rise(amount) {
      wanted = Math.max(0, Math.min(1, amount));
    },
    lookAt(at) {
      target = at;
    },
    greet() {
      greeting = 0;
    },
  };
}
