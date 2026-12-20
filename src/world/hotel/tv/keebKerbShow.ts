import {
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { PALETTE } from '../../../core/palette';
import { ART } from '../../../art/style/artPalette';
import { Rng } from '../../../core/mathUtils';
import { blob } from '../../../art/style/asset';
import type { Expression } from '../../../art/style/faces';
import { addOutline, disposeTree, softMaterial, toonMaterial } from '../../../art/style/materials';
import { createPet, type PetHandle } from '../../../art/models/pets';
import { CueMarks, readingSeconds, SUBTITLE_GAP, type CueMark, type TvCue, type TvShow } from './shows';

/**
 * **"Keeb-Kerb!" — a gag cartoon** (Jim, 20 Dec 2026: *"a keeb-kirb
 * adventure show"*, then, on what kind: *"chaotic and like gag manga type
 * storylines"*).
 *
 * Three short episodes, each the shape a gag strip is: a deadpan setup in
 * the narrator's subtitles, an absurd escalation, a sudden reversal, and a
 * punchline. Slapstick, never meanness — nobody is hurt, everything is fine,
 * and the joke is on the situation:
 *
 * 1. **The Big Button** — he presses it. Nothing happens. Phew. Then it
 *    rains rubber ducks. Lots. LOTS.
 * 2. **Cake** — a very small cake, a little more sugar, a much bigger cake,
 *    which falls over. He eats it anyway.
 * 3. **Boing!** — a spring: boing, BOING, BOOOOING, and he is gone. He has
 *    not come down yet. Then he does, flat as a pancake. He is fine.
 *
 * **A running gag** across all three: a snail crossing the meadow behind
 * everything, a little further on in each episode's wide shot, cut to
 * deadpan ("Meanwhile, the snail."), and finishing at last in the third —
 * which took three whole episodes.
 *
 * **Manga reactions** drawn over the picture, on his head where it is on
 * screen: a big sweat drop, shock lines bursting round him, focus lines
 * rushing in for anything fast, and a burst star for every bonk. His own
 * face does the rest (`setExpression`).
 *
 * The subtitles are the narrator, **deadpan and short**, and the timing is
 * comic: each line held long enough for a six-year-old to read it
 * ({@link readingSeconds}), with silent beats before the punchlines.
 */

/** Keeb-Kerb's height in this little world, metres — everything else is sized round him. */
const HERO_HEIGHT = 1;
const STRIDES_PER_SECOND = 1.9;

const SKY = new Color(PALETTE.skyDayTop).lerp(new Color(PALETTE.skyDayBottom), 0.55).getHex();

/** Where every gag happens, along the path. */
const STAGE_X = -3;
/** The meadow's hill, behind the stage to the right. */
const HILL_X = 9;
const HILL_RADIUS = 7;
const HILL_HEIGHT = 2.2;

/** The snail's crawl, behind the path: from here in the first episode to the ribbon in the last. */
const SNAIL_Z = -3.2;
const SNAIL_FROM = -8.5;
const SNAIL_FINISH = 2.2;

/** The button's top, metres: where he stands on it. */
const BUTTON_TOP = 0.62;
/** Rubber ducks in the downpour. */
const DUCKS = 64;
/** Seconds between one duck and the next starting to fall. */
const DUCK_EVERY = 0.13;

/** The cake as baked, metres, before any extra sugar. */
const CAKE_RADIUS = 0.5;
const CAKE_HEIGHT = 0.82;

/** The spring's coil height at rest, and its pad. */
const SPRING_HEIGHT = 0.7;
const SPRING_RINGS = 6;

/**
 * **Where her pets react** (`TvShow.takeCue`), by the beat's line: `at` is how
 * far through the beat the gag lands — the bonk, the pop, the BOING — and
 * `kind` a hop (`'big'`) or a happy face (`'small'`).
 */
const BEAT_CUES: ReadonlyMap<string, { readonly at: number; readonly kind: TvCue }> = new Map([
  ['Keeb-Kerb in: The Big Button!', { at: 0.1, kind: 'small' }],
  ['He pressed it.', { at: 0.55, kind: 'big' }],
  ['Phew.', { at: 0.1, kind: 'small' }],
  ['Then it rained rubber ducks.', { at: 0.1, kind: 'big' }],
  ['LOTS.', { at: 0.05, kind: 'big' }],
  ['The snail was having a lovely time.', { at: 0.3, kind: 'small' }],
  ['Keeb-Kerb in: Cake!', { at: 0.1, kind: 'small' }],
  ['He added a bit more sugar.', { at: 0.5, kind: 'big' }],
  ['Much bigger.', { at: 0.1, kind: 'big' }],
  ['Then it fell over.', { at: 0.42, kind: 'big' }],
  ['He ate it anyway.', { at: 0.1, kind: 'big' }],
  ['Meanwhile, the snail had brought a fork.', { at: 0.2, kind: 'small' }],
  ['Keeb-Kerb in: Boing!', { at: 0.1, kind: 'small' }],
  ['Boing.', { at: 0.5, kind: 'small' }],
  ['BOING.', { at: 0.3, kind: 'big' }],
  ['BOOOOING!', { at: 0.25, kind: 'big' }],
  ['Meanwhile, the snail finished crossing the meadow.', { at: 0.6, kind: 'big' }],
  ['Then he came down.', { at: 0.3, kind: 'big' }],
  ['He was fine.', { at: 0.1, kind: 'big' }],
] as const);

/** Where the ground is at `x`: the meadow is flat, the hill a smooth mound. */
function groundY(x: number): number {
  const d = Math.abs(x - HILL_X);
  if (d >= HILL_RADIUS) return 0;
  const k = 1 - d / HILL_RADIUS;
  return HILL_HEIGHT * k * k * (3 - 2 * k);
}

/** Everything a beat sets for its moment. Reset to calm at the start of each frame. */
interface Stage {
  /** Keeb-Kerb: where his feet are, which way he faces (0 at the camera), his face, and how squashed. */
  readonly hero: { x: number; y: number; turn: number; face: Expression; walking: boolean; squashY: number; shown: boolean };
  readonly eye: Vector3;
  readonly at: Vector3;
  fov: number;
  /** The reactions, 0 to 1 each. */
  sweat: number;
  shock: number;
  speed: number;
  /** A bonk's burst star, and where in the world it is. */
  bonk: number;
  readonly bonkAt: Vector3;
  /** Where the focus lines rush towards, in the world; the hero's head when unset. */
  speedAt: Vector3 | null;
  /** The snail: where it is, and whether it is riding a duck. */
  readonly snail: { x: number; y: number; z: number; turn: number; riding: boolean; fork: boolean };
}

/** One beat of an episode: what the narrator says over it (or nothing), how long, and what happens. */
interface Beat {
  readonly line: string | null;
  readonly seconds: number;
  /** This moment of it: `u` 0 to 1 through the beat, `t` seconds into it. */
  stage(s: Stage, u: number, t: number): void;
}

interface Episode {
  readonly beats: readonly Beat[];
  /** Which props are out in this episode. */
  readonly props: readonly Group[];
  readonly seconds: number;
}

/** A beat with a line, held long enough to read it, and `extra` seconds more for the gag to land. */
function say(line: string, stage: Beat['stage'], extra = 0): Beat {
  return { line, seconds: readingSeconds(line) + SUBTITLE_GAP + extra, stage };
}

/** A beat with nothing said: the pause before a punchline. */
function hush(seconds: number, stage: Beat['stage']): Beat {
  return { line: null, seconds, stage };
}

function smooth(k: number): number {
  const t = Math.min(1, Math.max(0, k));
  return t * t * (3 - 2 * t);
}

/** A hop's height, `u` 0 to 1 through it. */
function hop(u: number, height: number): number {
  return Math.sin(Math.min(1, Math.max(0, u)) * Math.PI) * height;
}

export function createKeebKerbShow(): TvShow {
  const scene = new Scene();
  scene.background = new Color(SKY);
  scene.fog = new Fog(SKY, 26, 60);
  scene.add(new HemisphereLight(PALETTE.ambientDay, PALETTE.grass, 1.6));
  const sun = new DirectionalLight(PALETTE.sunDay, 2.1);
  sun.position.set(-6, 14, 9);
  scene.add(sun, sun.target);

  // ---------------------------------------------------------- the meadow
  const scenery = new Group();
  scene.add(scenery);
  const rng = new Rng(0x6b6b);
  const grass = new Mesh(new PlaneGeometry(90, 50), softMaterial(PALETTE.keebLeafLight));
  grass.rotation.x = -Math.PI / 2; // flat-ok: the cartoon's own flat scene, rendered into the TV's picture, never in the park
  scenery.add(grass);
  const path = new Mesh(new PlaneGeometry(26, 1.5), toonMaterial(PALETTE.pathSand));
  path.rotation.x = -Math.PI / 2; // flat-ok: the cartoon's own flat scene
  path.position.set(-2, 0.01, 0.6);
  scenery.add(path);
  const profile: Vector2[] = [];
  for (let i = 0; i <= 16; i += 1) {
    const r = (HILL_RADIUS * i) / 16;
    profile.push(new Vector2(r, groundY(HILL_X + r) + 0.015));
  }
  profile.reverse();
  const hill = new Mesh(new LatheGeometry(profile, 40), softMaterial(PALETTE.keebLeaf));
  hill.position.set(HILL_X, 0, -6);
  scenery.add(hill);
  // Candy trees behind the path (every camera stands in front of it), and a few far in front.
  const trunk = toonMaterial(PALETTE.woodLight);
  const crowns = [PALETTE.keebCandyPink, PALETTE.keebLeafPale, PALETTE.keebBoingPale, PALETTE.markerLemon].map((c) => toonMaterial(c));
  for (let i = 0; i < 16; i += 1) {
    const x = -16 + rng.unit() * 28;
    const z = rng.unit() < 0.8 ? -(4.5 + rng.unit() * 9) : 12 + rng.unit() * 4;
    const tree = new Group();
    const stem = new Mesh(new CylinderGeometry(0.14, 0.2, 1.4, 10), trunk);
    stem.position.y = 0.7;
    const crown = blob(0.9 + rng.unit() * 0.5, crowns[i % crowns.length]!, [1, 0.9, 1]);
    crown.position.y = 1.9;
    addOutline(crown, 0.03);
    tree.add(stem, crown);
    tree.position.set(x, 0, z);
    scenery.add(tree);
  }
  const cloudMaterial = softMaterial(PALETTE.blossomWhite);
  for (let i = 0; i < 7; i += 1) {
    const cloud = new Group();
    for (let j = 0; j < 3; j += 1) cloud.add(blob(1.2 + j * 0.3, cloudMaterial, [1.4, 0.7, 1]).translateX(j * 1.4 - 1.4));
    cloud.position.set(-22 + i * 7 + rng.unit() * 3, 9 + rng.unit() * 4, -18 - rng.unit() * 8);
    scenery.add(cloud);
  }

  // ---------------------------------------------------------- the hero
  const hero: PetHandle = createPet('keebKerb');
  const heroScale = HERO_HEIGHT / Math.max(0.1, hero.height);
  hero.root.scale.setScalar(heroScale);
  scene.add(hero.root);
  // Cream on his head, after the cake.
  const cream = blob(0.22, toonMaterial(PALETTE.blossomWhite), [1.3, 0.6, 1.2]);
  addOutline(cream, 0.015);
  const cherry = blob(0.08, toonMaterial(PALETTE.markerPink));
  cherry.position.y = 0.14;
  cream.add(cherry);
  scene.add(cream);

  // ---------------------------------------------------------- the snail
  const snail = new Group();
  const shell = blob(0.24, toonMaterial(PALETTE.keebCandyPink), [1, 1, 0.8]);
  shell.position.set(-0.04, 0.3, 0);
  addOutline(shell, 0.015);
  const swirl = new Mesh(new TorusGeometry(0.12, 0.03, 8, 20), toonMaterial(PALETTE.keebLeafPetal));
  swirl.position.set(-0.04, 0.3, 0.19);
  const foot = blob(0.13, toonMaterial(PALETTE.keebLeafPale), [2.6, 0.55, 0.9]);
  foot.position.set(0.06, 0.07, 0);
  addOutline(foot, 0.012);
  const neck = blob(0.09, toonMaterial(PALETTE.keebLeafPale), [0.8, 1.4, 0.8]);
  neck.position.set(0.3, 0.16, 0);
  snail.add(shell, swirl, foot, neck);
  const stalkMaterial = toonMaterial(PALETTE.keebLeafPale);
  const eyeMaterial = toonMaterial(ART.ink);
  for (const side of [-1, 1]) {
    const stalk = new Mesh(new CylinderGeometry(0.012, 0.016, 0.16, 6), stalkMaterial);
    stalk.position.set(0.34, 0.31, side * 0.04);
    stalk.rotation.z = -0.25;
    const ball = blob(0.03, eyeMaterial);
    ball.position.set(0.36, 0.4, side * 0.045);
    snail.add(stalk, ball);
  }
  // Its very small fork, carried on its shell.
  const fork = new Group();
  const forkMaterial = toonMaterial(PALETTE.stoneGrey);
  const handle = new Mesh(new CylinderGeometry(0.008, 0.008, 0.22, 6), forkMaterial);
  fork.add(handle);
  for (const dx of [-0.018, 0, 0.018]) {
    const tine = new Mesh(new CylinderGeometry(0.005, 0.005, 0.06, 5), forkMaterial);
    tine.position.set(dx, 0.13, 0);
    fork.add(tine);
  }
  fork.position.set(-0.05, 0.6, 0);
  fork.rotation.z = 0.35;
  snail.add(fork);
  scene.add(snail);
  // The finish line at the end of its crawl: chequers on the ground (nothing to stand between the
  // camera and the snail as it crosses), and a chequered flag on the far side.
  const finish = new Group();
  const chequerMaterials = [toonMaterial(ART.ink), toonMaterial(PALETTE.blossomWhite)];
  const chequers = new Group();
  chequers.rotation.x = -Math.PI / 2; // flat-ok: the cartoon's own flat scene: a finish line painted on its meadow
  chequers.position.y = 0.012;
  const square = new PlaneGeometry(0.12, 0.12);
  for (let i = 0; i < 2; i += 1) {
    for (let j = 0; j < 12; j += 1) {
      const tile = new Mesh(square, chequerMaterials[(i + j) % 2]!);
      tile.position.set((i - 0.5) * 0.12, (j - 5.5) * 0.12, 0);
      chequers.add(tile);
    }
  }
  const flagPost = new Mesh(new CylinderGeometry(0.03, 0.03, 1.0, 8), toonMaterial(PALETTE.blossomWhite));
  flagPost.position.set(0, 0.5, -0.85);
  const flag = new Group();
  const flagSquare = new BoxGeometry(0.1, 0.1, 0.012);
  for (let i = 0; i < 4; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      const tile = new Mesh(flagSquare, chequerMaterials[(i + j) % 2]!);
      tile.position.set(0.05 + i * 0.1, j * 0.1, 0);
      flag.add(tile);
    }
  }
  flag.position.set(0.03, 0.72, -0.85);
  finish.add(chequers, flagPost, flag);
  finish.position.set(SNAIL_FINISH + 0.45, 0, SNAIL_Z);
  scene.add(finish);

  // ---------------------------------------------------------- episode 1: the button and the ducks
  const button = new Group();
  const buttonPost = new Mesh(new CylinderGeometry(0.3, 0.36, BUTTON_TOP - 0.12, 20), toonMaterial(PALETTE.markerLemon));
  buttonPost.position.y = (BUTTON_TOP - 0.12) / 2;
  addOutline(buttonPost, 0.015);
  const dome = blob(0.3, toonMaterial(PALETTE.flowerRed), [1, 0.6, 1]);
  dome.position.y = BUTTON_TOP - 0.12;
  addOutline(dome, 0.015);
  button.add(buttonPost, dome);
  button.position.set(STAGE_X, 0, 0);
  scene.add(button);

  const duckYellow = toonMaterial(PALETTE.keebSparkYellow);
  const duckBeakMaterial = toonMaterial(PALETTE.keebBoingBoot);
  const duckBodies = new InstancedMesh(new SphereGeometry(0.2, 12, 10), duckYellow, DUCKS);
  const duckHeads = new InstancedMesh(new SphereGeometry(0.13, 12, 10), duckYellow, DUCKS);
  const duckBeaks = new InstancedMesh(new ConeGeometry(0.05, 0.13, 8), duckBeakMaterial, DUCKS);
  const duckEyeMaterial = toonMaterial(ART.ink);
  const duckEyes = new InstancedMesh(new SphereGeometry(0.03, 8, 6), duckEyeMaterial, DUCKS * 2);
  const ducks = new Group();
  for (const part of [duckBodies, duckHeads, duckBeaks, duckEyes]) {
    part.frustumCulled = false;
    ducks.add(part);
  }
  scene.add(ducks);
  const duckSeeds = Array.from({ length: DUCKS }, (_, i) => {
    const r = 0.25 + Math.sqrt(rng.unit()) * 2.1;
    const a = rng.unit() * Math.PI * 2;
    // A heap: the more have fallen, and the nearer the middle, the higher each one rests.
    const rest = 0.17 + (0.35 + 0.75 * (i / DUCKS)) * Math.max(0, 1 - r / 2.6) + rng.unit() * 0.08;
    return { x: STAGE_X + Math.cos(a) * r, z: Math.sin(a) * r * 0.8, rest, yaw: rng.unit() * Math.PI * 2, from: 8 + rng.unit() * 3 };
  });
  // The duck the snail rides down the heap.
  const riderDuck = new Group();
  const riderBody = new Mesh(duckBodies.geometry, duckYellow);
  riderBody.scale.set(1.25, 0.85, 1);
  const riderHead = new Mesh(duckHeads.geometry, duckYellow);
  riderHead.position.set(0.14, 0.17, 0);
  const riderBeak = new Mesh(duckBeaks.geometry, duckBeakMaterial);
  riderBeak.position.set(0.27, 0.15, 0);
  riderBeak.rotation.z = -Math.PI / 2;
  riderDuck.add(riderBody, riderHead, riderBeak);
  for (const side of [-1, 1]) {
    const eye = new Mesh(duckEyes.geometry, duckEyeMaterial);
    eye.position.set(0.22, 0.24, side * 0.08);
    riderDuck.add(eye);
  }
  scene.add(riderDuck);

  // ---------------------------------------------------------- episode 2: the cake
  const cake = new Group();
  const cakePivot = new Group();
  const plate = new Mesh(new CylinderGeometry(CAKE_RADIUS * 1.35, CAKE_RADIUS * 1.25, 0.04, 24), toonMaterial(PALETTE.blossomWhite));
  plate.position.y = 0.03;
  const layers: [number, number, number, number][] = [
    // radius, height, y, colour
    [CAKE_RADIUS, 0.3, 0.2, PALETTE.markerLemon],
    [CAKE_RADIUS * 1.03, 0.07, 0.385, PALETTE.blossomWhite],
    [CAKE_RADIUS, 0.26, 0.55, PALETTE.markerLemon],
    [CAKE_RADIUS * 1.05, 0.1, 0.73, PALETTE.keebCandyPink],
  ];
  for (const [r, h, y, colour] of layers) {
    const layer = new Mesh(new CylinderGeometry(r, r, h, 24), toonMaterial(colour));
    layer.position.y = y;
    addOutline(layer, 0.012);
    cake.add(layer);
  }
  const topCherry = blob(0.09, toonMaterial(PALETTE.markerPink));
  topCherry.position.y = CAKE_HEIGHT + 0.06;
  addOutline(topCherry, 0.01);
  cake.add(plate, topCherry);
  cakePivot.add(cake);
  scene.add(cakePivot);

  // ---------------------------------------------------------- episode 3: the spring
  const spring = new Group();
  const coil = new Group();
  const coilMaterial = toonMaterial(PALETTE.keebSparkBlue);
  for (let i = 0; i < SPRING_RINGS; i += 1) {
    const ring = new Mesh(new TorusGeometry(0.32, 0.05, 8, 24), coilMaterial);
    ring.rotation.x = Math.PI / 2; // flat-ok: the cartoon's own flat scene: a spring's coils, round its upright axis
    ring.position.y = ((i + 0.5) / SPRING_RINGS) * SPRING_HEIGHT;
    coil.add(ring);
  }
  const pad = new Mesh(new CylinderGeometry(0.4, 0.4, 0.08, 20), toonMaterial(PALETTE.markerPink));
  addOutline(pad, 0.012);
  const springBase = new Mesh(new CylinderGeometry(0.4, 0.44, 0.06, 20), toonMaterial(PALETTE.blossomWhite));
  springBase.position.y = 0.03;
  spring.add(coil, pad, springBase);
  spring.position.set(STAGE_X, 0, 0);
  scene.add(spring);

  // ---------------------------------------------------------- the reactions, over the picture
  const overlay = new Scene();
  const overlayCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const focusLines = new ShaderMaterial({
    name: 'tv.keebKerb.focusLines',
    uniforms: {
      ink: { value: displayRgb(ART.ink) },
      amount: { value: 0 },
      focus: { value: new Vector2() },
      aspect: { value: 16 / 9 },
      time: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    // Manga focus lines: thin wedges rushing in from the edges at a point,
    // flickering a few times a second. Raw display bytes out (SuiteTv's header).
    fragmentShader: /* glsl */ `
      uniform vec3 ink;
      uniform float amount;
      uniform vec2 focus;
      uniform float aspect;
      uniform float time;
      varying vec2 vUv;
      float hash(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        vec2 p = (vUv * 2.0 - 1.0 - focus) * vec2(aspect, 1.0);
        float r = length(p);
        float turn = atan(p.y, p.x) / 6.2831853 + 0.5;
        float n = 96.0;
        float slot = floor(turn * n);
        float across = fract(turn * n);
        float h = hash(slot + floor(time * 10.0) * 13.0);
        float thin = 0.08 + 0.16 * h;
        float line = step(abs(across - 0.5), thin) * step(0.45 + 0.5 * h, r);
        gl_FragColor = vec4(ink, amount * line * 0.6 * smoothstep(0.4, 1.0, r));
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const focusQuad = new Mesh(new PlaneGeometry(2, 2), focusLines);
  overlay.add(focusQuad);
  const stamp = (texture: CanvasTexture, order: number): { mesh: Mesh; material: MeshBasicMaterial; texture: CanvasTexture } => {
    const material = new MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    const mesh = new Mesh(new PlaneGeometry(1, 1), material);
    mesh.renderOrder = order;
    overlay.add(mesh);
    return { mesh, material, texture };
  };
  const shockStamp = stamp(shockLinesTexture(), 1);
  const sweatStamp = stamp(sweatDropTexture(), 2);
  const bonkStamp = stamp(bonkTexture(), 3);

  // ---------------------------------------------------------- the episodes
  const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 120);
  const s: Stage = {
    hero: { x: 0, y: 0, turn: 0, face: 'neutral', walking: false, squashY: 1, shown: true },
    eye: new Vector3(),
    at: new Vector3(),
    fov: 40,
    sweat: 0,
    shock: 0,
    speed: 0,
    bonk: 0,
    bonkAt: new Vector3(),
    speedAt: null,
    snail: { x: SNAIL_FROM, y: 0, z: SNAIL_Z, turn: 0, riding: false, fork: false },
  };
  /** Wide, from in front: the stage and the meadow behind it — and the snail in the background. */
  const wide = (x: number): void => {
    s.eye.set(x + 0.8, 2.5, 8.8);
    s.at.set(x + 0.4, 0.8, -0.6);
    s.fov = 44;
  };
  /** Waist up on him, from in front and a little to the side. */
  const medium = (x: number, y: number): void => {
    s.eye.set(x + 0.9, y + 1.25, 4.1);
    s.at.set(x, y + 0.62, 0);
    s.fov = 38;
  };
  /** His face, close. */
  const close = (x: number, y: number): void => {
    s.eye.set(x + 0.35, y + 0.95, 2.2);
    s.at.set(x, y + 0.72, 0);
    s.fov = 34;
  };
  /** Close on the snail, low, from in front of it. */
  const onSnail = (): void => {
    s.eye.set(s.snail.x + 0.9, 0.55, s.snail.z + 1.5);
    s.at.set(s.snail.x + 0.1, 0.25, s.snail.z);
    s.fov = 36;
  };
  const facing = 0.35;
  const heroAt = (x: number, y = 0, face: Expression = 'neutral'): void => {
    s.hero.x = x;
    s.hero.y = y;
    s.hero.face = face;
    s.hero.turn = facing;
  };

  // Episode 1: The Big Button.
  /** Seconds the ducks have been raining: carried on across the three beats they rain through. */
  let ducksTime = 0;
  const rainedFor: number[] = [];
  let snailRide = -1;
  const standX = STAGE_X - 0.95;
  const buttonPress = { at: 1 };
  const episode1: Beat[] = [
    say('Keeb-Kerb in: The Big Button!', (_s, u) => {
      heroAt(STAGE_X - 6 + u * (standX - STAGE_X + 6), 0, 'happy');
      s.hero.turn = Math.PI / 2;
      s.hero.walking = true;
      wide(STAGE_X - 1.5);
    }),
    say('Keeb-Kerb found a big red button.', () => {
      heroAt(standX, 0, 'happy');
      s.hero.turn = 1.0;
      medium(STAGE_X - 0.5, 0);
    }),
    say('He wondered what it did.', (_s, u) => {
      heroAt(standX, 0, u < 0.5 ? 'neutral' : 'frown');
      close(standX, 0);
      s.sweat = smooth((u - 0.2) * 4);
    }),
    say('He pressed it.', (_s, u) => {
      // One big hop onto it, the dome squashing as he lands.
      const k = Math.min(1, u / 0.55);
      heroAt(standX + (STAGE_X - standX) * smooth(k), hop(k, 0.9) + BUTTON_TOP * smooth(k), 'surprised');
      buttonPress.at = u < 0.5 ? 1 : 0.45;
      s.speed = u < 0.55 ? 1 : 0;
      if (u > 0.5 && u < 0.7) {
        s.bonk = 1 - (u - 0.5) / 0.2;
        s.bonkAt.set(STAGE_X, BUTTON_TOP, 0.3);
      }
      medium(STAGE_X - 0.4, 0.2);
    }),
    hush(1.3, () => {
      heroAt(STAGE_X, BUTTON_TOP, 'neutral');
      buttonPress.at = 0.45;
      wide(STAGE_X);
    }),
    say('Nothing happened.', () => {
      heroAt(STAGE_X, BUTTON_TOP, 'neutral');
      buttonPress.at = 0.45;
      medium(STAGE_X, BUTTON_TOP);
    }),
    say('Phew.', () => {
      heroAt(STAGE_X, BUTTON_TOP, 'happy');
      buttonPress.at = 0.45;
      close(STAGE_X, BUTTON_TOP);
    }),
    say('Then it rained rubber ducks.', (_s, _u, t) => {
      heroAt(STAGE_X, BUTTON_TOP, 'surprised');
      buttonPress.at = 0.45;
      ducksTime = t;
      s.shock = 1;
      // Looking up at him from low down, the sky full of falling ducks.
      s.eye.set(STAGE_X + 1.6, 0.6, 5.2);
      s.at.set(STAGE_X, 2.2, 0);
      s.fov = 50;
    }),
    say('Lots of rubber ducks.', (_s, _u, t) => {
      heroAt(STAGE_X, BUTTON_TOP, 'sad');
      buttonPress.at = 0.45;
      ducksTime = (rainedFor[0] ?? 0) + t;
      s.sweat = 1;
      medium(STAGE_X, BUTTON_TOP);
    }),
    say('LOTS.', (_s, _u, t) => {
      heroAt(STAGE_X, BUTTON_TOP, 'surprised');
      buttonPress.at = 0.45;
      ducksTime = (rainedFor[1] ?? 0) + t;
      s.shock = 1;
      s.speed = 0.7;
      wide(STAGE_X);
      s.eye.set(STAGE_X + 1.2, 3.4, 7.4);
    }, 0.4),
    hush(1.0, () => {
      heroAt(STAGE_X, BUTTON_TOP, 'neutral');
      buttonPress.at = 0.45;
      ducksTime = 99;
      s.sweat = 1;
      close(STAGE_X, BUTTON_TOP);
    }),
    say('The snail was having a lovely time.', (_s, u) => {
      heroAt(STAGE_X, BUTTON_TOP, 'neutral');
      buttonPress.at = 0.45;
      ducksTime = 99;
      snailRide = u;
      // Down the heap, the snail riding a duck, the camera riding along beside it.
      const k = smooth(u);
      const x = STAGE_X + 0.6 + k * 1.8;
      const y = 1.0 - k * 0.8;
      const z = 0.3 + k * 1.3;
      s.eye.set(x + 0.9, y + 0.45, z + 1.5);
      s.at.set(x - 0.1, y + 0.2, z);
      s.fov = 40;
    }),
  ];
  // 'Then it rained' is beat 7: the two after it carry its clock on.
  const RAIN_BEAT = 7;
  rainedFor.push(episode1[RAIN_BEAT]!.seconds, episode1[RAIN_BEAT]!.seconds + episode1[RAIN_BEAT + 1]!.seconds);

  // Episode 2: Cake.
  /** The cake as baked: very small. */
  const SMALL_CAKE = 0.18;
  let cakeScale = SMALL_CAKE;
  let cakeTip = 0;
  let creamOn = false;
  const cakeX = STAGE_X + 0.6;
  /** Where he stands beside the cake: backing off as it grows. */
  const besideCake = (): number => cakeX - CAKE_RADIUS * cakeScale - 0.65;
  /** Where the top of the big cake ends up, once it has fallen over to the right. */
  const cakeTop = (): number => cakeX + CAKE_RADIUS * 5 + CAKE_HEIGHT * 5;
  const episode2: Beat[] = [
    say('Keeb-Kerb in: Cake!', (_s, u) => {
      cakeScale = SMALL_CAKE;
      heroAt(besideCake() - 3 + u * 3, 0, 'happy');
      s.hero.turn = Math.PI / 2;
      s.hero.walking = u < 0.95;
      wide(STAGE_X);
    }),
    say('Keeb-Kerb made a cake.', () => {
      cakeScale = SMALL_CAKE;
      heroAt(besideCake(), 0, 'happy');
      medium(STAGE_X + 0.2, 0);
    }),
    say('A very small cake.', () => {
      cakeScale = SMALL_CAKE;
      heroAt(besideCake(), 0, 'neutral');
      // Down at the cake from his height, his feet beside it: it is very small.
      s.eye.set(cakeX + 0.7, 1.05, 1.9);
      s.at.set(cakeX - 0.35, 0.3, 0);
      s.fov = 40;
    }),
    say('He added a bit more sugar.', (_s, u) => {
      const k = Math.max(0, (u - 0.45) / 0.25);
      // A pop, overshooting, then settling.
      cakeScale = SMALL_CAKE + (1 - SMALL_CAKE) * Math.min(1.15, smooth(k) * 1.15) - (k > 1 ? 0.1 * Math.min(1, (k - 1) * 2) : 0);
      heroAt(besideCake(), hop(u * 1.8, 0.4), u > 0.5 ? 'surprised' : 'happy');
      if (k > 0 && k < 1) {
        s.bonk = 1 - k;
        s.bonkAt.set(cakeX, CAKE_HEIGHT * cakeScale, 0.3);
      }
      medium(STAGE_X + 0.4, 0);
    }),
    say('The cake got bigger.', (_s, u) => {
      cakeScale = 1 + 1.3 * smooth(u * 1.5);
      heroAt(besideCake(), 0, 'surprised');
      s.shock = 1;
      s.sweat = smooth(u * 2);
      wide(STAGE_X);
    }),
    say('Much bigger.', (_s, u) => {
      cakeScale = 2.3 + 2.7 * smooth(u * 1.4);
      heroAt(besideCake(), 0, 'sad');
      s.sweat = 1;
      s.speed = 0.8;
      s.speedAt = new Vector3(cakeX, CAKE_HEIGHT * cakeScale, 0);
      // Pulling back and tipping up to fit it in.
      s.eye.set(STAGE_X + 1, 1.2, 9 + u * 3);
      s.at.set(STAGE_X + 0.3, 2.2 + u * 1.2, 0);
      s.fov = 50;
    }),
    hush(1.0, (_s, u) => {
      cakeScale = 5;
      cakeTip = Math.sin(u * Math.PI * 4) * 0.04 + 0.04;
      heroAt(besideCake(), 0, 'sad');
      s.sweat = 1;
      s.eye.set(STAGE_X + 1, 1.2, 12);
      s.at.set(STAGE_X + 0.3, 3.4, 0);
      s.fov = 50;
    }),
    say('Then it fell over.', (_s, u) => {
      cakeScale = 5;
      cakeTip = smooth(Math.min(1, u / 0.45)) * (Math.PI / 2);
      heroAt(besideCake(), 0, 'surprised');
      s.shock = u < 0.4 ? 1 : 0;
      if (u > 0.42 && u < 0.7) {
        s.bonk = 1 - (u - 0.42) / 0.28;
        s.bonkAt.set(cakeX + CAKE_RADIUS * 5 + CAKE_HEIGHT * 5 * 0.75, 0.9, 1.5);
      }
      s.eye.set(STAGE_X + 1.5, 2.4, 13.5);
      s.at.set(STAGE_X + 1.5, 1.8, 0);
      s.fov = 52;
    }),
    say('He ate it anyway.', () => {
      cakeScale = 5;
      cakeTip = Math.PI / 2;
      creamOn = true;
      // At its top end where it fell, cream on his head, delighted.
      heroAt(cakeTop() + 0.75, 0, 'happy');
      s.hero.turn = -0.5;
      s.eye.set(cakeTop() + 2.2, 1.7, 6.8);
      s.at.set(cakeTop() - 0.9, 1.3, 0);
      s.fov = 44;
    }, 0.4),
    hush(0.8, () => {
      cakeScale = 5;
      cakeTip = Math.PI / 2;
      creamOn = true;
      s.snail.fork = true;
      onSnail();
    }),
    say('Meanwhile, the snail had brought a fork.', () => {
      cakeScale = 5;
      cakeTip = Math.PI / 2;
      creamOn = true;
      s.snail.fork = true;
      onSnail();
    }),
  ];

  // Episode 3: Boing!
  let squeeze = 1;
  const padTop = (): number => SPRING_HEIGHT * squeeze + 0.08;
  const episode3: Beat[] = [
    say('Keeb-Kerb in: Boing!', (_s, u) => {
      squeeze = 1;
      heroAt(STAGE_X - 5 + u * 3.6, 0, 'happy');
      s.hero.turn = Math.PI / 2;
      s.hero.walking = u < 0.95;
      wide(STAGE_X);
    }),
    say('Keeb-Kerb found a bouncy spring.', (_s, u) => {
      squeeze = 1;
      const k = Math.min(1, u / 0.5);
      heroAt(STAGE_X - 1.4 + 1.4 * smooth(k), hop(k, 0.6) + padTop() * smooth(k), 'happy');
      medium(STAGE_X, 0.4);
    }),
    say('Boing.', (_s, u) => {
      squeeze = 1 - 0.3 * Math.max(0, Math.sin(u * Math.PI * 2 + Math.PI));
      heroAt(STAGE_X, padTop() + hop(u * 2 % 1, 0.5), 'happy');
      medium(STAGE_X, 0.6);
    }),
    say('BOING.', (_s, u) => {
      squeeze = 1 - 0.45 * Math.max(0, Math.sin(u * Math.PI * 2 + Math.PI));
      heroAt(STAGE_X, padTop() + hop(u * 1.6 % 1, 1.8), 'surprised');
      s.speed = 0.6;
      wide(STAGE_X);
    }),
    say('BOOOOING!', (_s, u) => {
      squeeze = u < 0.2 ? 1 - 0.6 * smooth(u / 0.2) : 1;
      const up = Math.max(0, u - 0.2);
      heroAt(STAGE_X, padTop() + up * up * 60, 'surprised');
      s.speed = 1;
      s.shock = u < 0.35 ? 1 : 0;
      wide(STAGE_X);
    }),
    hush(1.6, () => {
      squeeze = 1;
      s.hero.shown = false;
      // The empty spring, and the empty sky over it.
      s.eye.set(STAGE_X + 0.6, 1.0, 4.4);
      s.at.set(STAGE_X, 1.4, 0);
      s.fov = 44;
    }),
    say('He has not come down yet.', () => {
      squeeze = 1;
      s.hero.shown = false;
      s.eye.set(STAGE_X + 0.6, 1.0, 4.4);
      s.at.set(STAGE_X, 1.4, 0);
      s.fov = 44;
    }, 0.5),
    say('Meanwhile, the snail finished crossing the meadow.', (_s, u) => {
      s.hero.shown = false;
      s.snail.x = SNAIL_FINISH - 0.5 + u * 1.2;
      // Through the ribbon: a burst.
      if (u > 0.55 && u < 0.85) {
        s.bonk = 1 - (u - 0.55) / 0.3;
        s.bonkAt.set(SNAIL_FINISH + 0.45, 0.45, SNAIL_Z);
      }
      onSnail();
      s.eye.x += 0.4;
    }),
    say('It took three whole episodes.', () => {
      s.hero.shown = false;
      s.snail.x = SNAIL_FINISH + 0.7;
      onSnail();
    }, 0.4),
    say('Then he came down.', (_s, u) => {
      // Straight down out of the sky, onto the spring — flat.
      const k = Math.min(1, u / 0.3);
      squeeze = k < 1 ? 1 : 0.55;
      heroAt(STAGE_X, padTop() + (1 - k) * 14, k < 1 ? 'surprised' : 'sad');
      s.hero.squashY = k < 1 ? 1.15 : 0.32;
      s.speed = k < 1 ? 1 : 0;
      if (k >= 1 && u < 0.5) {
        s.bonk = 1 - (u - 0.3) / 0.2;
        s.bonkAt.set(STAGE_X, padTop() + 0.15, 0.4);
      }
      if (k >= 1) s.sweat = 1;
      medium(STAGE_X, 0.5);
    }),
    hush(0.9, () => {
      squeeze = 0.55;
      heroAt(STAGE_X, padTop(), 'sad');
      s.hero.squashY = 0.32;
      s.sweat = 1;
      medium(STAGE_X, 0.5);
    }),
    say('He was fine.', (_s, u) => {
      // Pop! Back to his own shape, one big happy bounce.
      squeeze = 1;
      const k = Math.min(1, u / 0.25);
      heroAt(STAGE_X, padTop() + hop(Math.min(1, u * 1.6), 0.9), 'happy');
      s.hero.squashY = 0.32 + 0.68 * smooth(k) + (k < 1 ? 0 : 0.12 * Math.sin(u * 30) * Math.max(0, 1 - u * 1.5));
      medium(STAGE_X, 0.5);
    }, 0.6),
  ];

  const episodes: Episode[] = [
    { beats: episode1, props: [button, ducks, riderDuck], seconds: 0 },
    { beats: episode2, props: [cakePivot], seconds: 0 },
    { beats: episode3, props: [spring, finish], seconds: 0 },
  ].map((episode) => ({ ...episode, seconds: episode.beats.reduce((sum, beat) => sum + beat.seconds, 0) }));
  const total = episodes.reduce((sum, episode) => sum + episode.seconds, 0);
  // Her pets' cues: where in each beat its gag lands (`BEAT_CUES`).
  const marks: CueMark[] = [];
  let beatStart = 0;
  for (const episode of episodes) {
    for (const beat of episode.beats) {
      const cue = beat.line ? BEAT_CUES.get(beat.line) : undefined;
      if (cue) marks.push({ at: beatStart + cue.at * beat.seconds, kind: cue.kind });
      beatStart += beat.seconds;
    }
  }
  const cues = new CueMarks(marks, total);
  /** Each episode's own snail: a little further on each time, crawling a little in each. */
  const snailBase = [SNAIL_FROM, (SNAIL_FROM + SNAIL_FINISH) / 2 - 2, SNAIL_FINISH - 3.5];

  /** The episode, beat and moment at `seconds` into the film. */
  const at = (seconds: number): { episode: number; beat: Beat | undefined; index: number; t: number; u: number; into: number } => {
    let left = ((seconds % total) + total) % total;
    for (let e = 0; e < episodes.length; e += 1) {
      const episode = episodes[e]!;
      if (left >= episode.seconds) {
        left -= episode.seconds;
        continue;
      }
      const into = left;
      for (let i = 0; i < episode.beats.length; i += 1) {
        const beat = episode.beats[i]!;
        if (left < beat.seconds) return { episode: e, beat, index: i, t: left, u: left / beat.seconds, into };
        left -= beat.seconds;
      }
    }
    return { episode: 0, beat: episodes[0]?.beats[0], index: 0, t: 0, u: 0, into: 0 };
  };

  let clock = 0;
  let filmStart = 0;
  let stride = 0;
  const head = new Vector3();
  const ndc = new Vector3();
  const duckMatrix = new Matrix4();
  const duckPart = new Matrix4();
  const duckTurn = new Quaternion();
  const duckAt = new Vector3();
  const one = new Vector3(1, 1, 1);
  const headLocal = new Matrix4().makeTranslation(0.14, 0.17, 0);
  const beakLocal = new Matrix4().makeTranslation(0.27, 0.15, 0).multiply(new Matrix4().makeRotationZ(-Math.PI / 2));
  const bodyLocal = new Matrix4().makeScale(1.25, 0.85, 1);
  const eyeLocal = [-1, 1].map((side) => new Matrix4().makeTranslation(0.22, 0.24, side * 0.08));

  /** Every duck where it is `time` seconds after they started raining. */
  const rainDucks = (time: number): void => {
    let shown = 0;
    for (let i = 0; i < DUCKS; i += 1) {
      const seed = duckSeeds[i]!;
      const since = time - i * DUCK_EVERY;
      if (since < 0) break;
      const fall = seed.from - 9 * since * since;
      // A little bounce where it lands.
      const settled = seed.rest + Math.abs(Math.sin(Math.min(1, Math.max(0, -fall + seed.rest) * 2) * Math.PI)) * 0.08;
      duckAt.set(seed.x, Math.max(fall, settled), seed.z);
      duckTurn.setFromAxisAngle(UP, seed.yaw + since * (fall > seed.rest ? 3 : 0));
      duckMatrix.compose(duckAt, duckTurn, one);
      duckBodies.setMatrixAt(shown, duckPart.multiplyMatrices(duckMatrix, bodyLocal));
      duckHeads.setMatrixAt(shown, duckPart.multiplyMatrices(duckMatrix, headLocal));
      duckBeaks.setMatrixAt(shown, duckPart.multiplyMatrices(duckMatrix, beakLocal));
      duckEyes.setMatrixAt(shown * 2, duckPart.multiplyMatrices(duckMatrix, eyeLocal[0]!));
      duckEyes.setMatrixAt(shown * 2 + 1, duckPart.multiplyMatrices(duckMatrix, eyeLocal[1]!));
      shown += 1;
    }
    for (const part of [duckBodies, duckHeads, duckBeaks]) {
      part.count = shown;
      part.instanceMatrix.needsUpdate = true;
    }
    duckEyes.count = shown * 2;
    duckEyes.instanceMatrix.needsUpdate = true;
  };

  /** This moment of the film, set up: the stage, the props, the camera. */
  const pose = (): void => {
    const now = at(clock - filmStart);
    // Calm, then whatever the beat says.
    s.hero.walking = false;
    s.hero.squashY = 1;
    s.hero.shown = true;
    s.sweat = 0;
    s.shock = 0;
    s.speed = 0;
    s.bonk = 0;
    s.speedAt = null;
    s.snail.x = (snailBase[now.episode] ?? SNAIL_FROM) + now.into * 0.035;
    s.snail.y = 0;
    s.snail.z = SNAIL_Z;
    s.snail.turn = 0;
    s.snail.fork = false;
    buttonPress.at = 1;
    ducksTime = -1;
    snailRide = -1;
    cakeScale = SMALL_CAKE;
    cakeTip = 0;
    creamOn = false;
    squeeze = 1;
    for (const [e, episode] of episodes.entries()) for (const prop of episode.props) prop.visible = e === now.episode;
    now.beat?.stage(s, now.u, now.t);

    // Keeb-Kerb.
    const h = s.hero;
    hero.root.visible = h.shown;
    hero.root.position.set(h.x, h.y, 0);
    hero.root.rotation.y = h.turn;
    const squashXZ = 1 / Math.sqrt(Math.max(0.2, h.squashY));
    hero.root.scale.set(heroScale * squashXZ, heroScale * h.squashY, heroScale * squashXZ);
    hero.setExpression(h.face);
    hero.setWalkPhase(stride % 1, h.walking ? 1 : 0);
    hero.root.updateMatrixWorld(true);
    hero.head.getWorldPosition(head);
    cream.visible = creamOn && h.shown;
    cream.position.set(head.x, head.y + 0.28 * h.squashY, head.z);

    // Episode 1's props.
    dome.scale.set(1, 0.6 * buttonPress.at, 1);
    if (now.episode === 0) {
      if (ducksTime >= 0) rainDucks(ducksTime);
      else for (const part of [duckBodies, duckHeads, duckBeaks, duckEyes]) part.count = 0;
    }
    riderDuck.visible = now.episode === 0 && snailRide >= 0;
    if (snailRide >= 0) {
      const k = smooth(snailRide);
      riderDuck.position.set(STAGE_X + 0.6 + k * 1.8, 1.0 - k * 0.8, 0.3 + k * 1.3);
      riderDuck.rotation.set(0, -0.5, -0.35 * (1 - k));
      s.snail.x = riderDuck.position.x - 0.05;
      s.snail.y = riderDuck.position.y + 0.14;
      s.snail.z = riderDuck.position.z;
      s.snail.turn = -0.5;
    }

    // Episode 2's cake: tipping over from its far edge, away from him.
    cakePivot.position.set(cakeX + CAKE_RADIUS * cakeScale, 0, 0);
    cake.position.set(-CAKE_RADIUS * cakeScale, 0, 0);
    cake.scale.setScalar(cakeScale);
    cakePivot.rotation.set(0, 0, -cakeTip);

    // Episode 3's spring.
    coil.scale.set(1, squeeze, 1);
    pad.position.y = SPRING_HEIGHT * squeeze + 0.04;

    // The snail.
    snail.position.set(s.snail.x, s.snail.y, s.snail.z);
    snail.rotation.y = s.snail.turn;
    fork.visible = s.snail.fork;

    camera.position.copy(s.eye);
    camera.lookAt(s.at);
    camera.fov = s.fov;
  };

  /** The reactions over the picture, where his head is on it. */
  const react = (aspect: number): void => {
    camera.updateMatrixWorld(true);
    ndc.copy(head).project(camera);
    const onScreen = s.hero.shown && ndc.z < 1;
    // Focus lines rush at him, or at whatever the beat points them at.
    if (s.speedAt) ndc.copy(s.speedAt).project(camera);
    focusLines.uniforms.amount!.value = s.speed;
    (focusLines.uniforms.focus!.value as Vector2).set(ndc.x, ndc.y);
    focusLines.uniforms.aspect!.value = aspect;
    focusLines.uniforms.time!.value = clock;
    focusQuad.visible = s.speed > 0;
    ndc.copy(head).project(camera);
    // How big his head is on the picture, roughly: the stamps are sized to it.
    const distance = Math.max(0.5, camera.position.distanceTo(head));
    const headSize = Math.min(1.4, (0.9 / distance) / Math.tan((camera.fov * Math.PI) / 360));
    const place = (stamp: { mesh: Mesh; material: MeshBasicMaterial }, amount: number, x: number, y: number, size: number): void => {
      stamp.mesh.visible = amount > 0.01;
      stamp.material.opacity = Math.min(1, amount * 1.5);
      stamp.mesh.position.set(x, y, 0);
      stamp.mesh.scale.set(size / aspect, size, 1);
    };
    const pulse = 1 + 0.06 * Math.sin(clock * 18);
    place(shockStamp, onScreen ? s.shock : 0, ndc.x, ndc.y, headSize * 2.1 * pulse);
    const slide = (clock * 0.25) % 0.08;
    place(sweatStamp, onScreen ? s.sweat : 0, ndc.x + (headSize * 0.42) / aspect, ndc.y + headSize * (0.3 - slide), headSize * 0.5);
    ndc.copy(s.bonkAt).project(camera);
    place(bonkStamp, s.bonk, ndc.x, ndc.y, 0.55 * (1.3 - 0.3 * s.bonk));
  };

  const advance = (dt: number): void => {
    cues.pass(clock - filmStart, clock + dt - filmStart);
    clock += dt;
    stride += dt * STRIDES_PER_SECOND;
    hero.update?.(dt, clock);
  };

  /** The narrator's line this moment, or null: off for the gap at each beat's end, so a new line reads as new. */
  const subtitle = (): string | null => {
    const now = at(clock - filmStart);
    if (!now.beat?.line) return null;
    return now.t < now.beat.seconds - SUBTITLE_GAP ? now.beat.line : null;
  };

  // Its button on the remote: the ducks raining down on him.
  const rainedAt = episode1.slice(0, RAIN_BEAT).reduce((sum, beat) => sum + beat.seconds, 0) + 2.2;

  return {
    id: 'keebKerb',
    posterAt: rainedAt,
    advance,
    draw(renderer: WebGLRenderer, target: WebGLRenderTarget): void {
      pose();
      const aspect = target.width / Math.max(1, target.height);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      renderer.setRenderTarget(target);
      renderer.setClearColor(SKY, 1);
      renderer.clear(true, true, true);
      renderer.render(scene, camera);
      react(aspect);
      renderer.clearDepth();
      renderer.render(overlay, overlayCamera);
    },
    warm(renderer: WebGLRenderer, target: WebGLRenderTarget): Promise<void> {
      pose();
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      // Everything that is only out for part of the film, out for the compile.
      const parts = [button, ducks, riderDuck, cakePivot, spring, finish, cream, fork, focusQuad, shockStamp.mesh, sweatStamp.mesh, bonkStamp.mesh];
      const shown = parts.map((part) => part.visible);
      for (const part of parts) part.visible = true;
      for (const part of [duckBodies, duckHeads, duckBeaks]) part.count = DUCKS;
      duckEyes.count = DUCKS * 2;
      try {
        return Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(overlay, overlayCamera)]).then(() => undefined);
      } finally {
        parts.forEach((part, i) => (part.visible = shown[i] ?? false));
        renderer.setRenderTarget(previous);
      }
    },
    subtitle,
    takeCue: () => cues.take(),
    rewind(): void {
      filmStart = clock;
    },
    dispose(): void {
      hero.dispose?.();
      scene.remove(hero.root);
      disposeTree(scene);
      for (const stampOf of [shockStamp, sweatStamp, bonkStamp]) {
        stampOf.material.dispose();
        stampOf.texture.dispose();
        stampOf.mesh.geometry.dispose();
      }
      focusLines.dispose();
      focusQuad.geometry.dispose();
    },
  };
}

const UP = new Vector3(0, 1, 0); // flat-ok: the cartoon's own flat scene, whose ground is its y = 0 plane, not the planet

/** A colour as the screen's own bytes, 0–1 — what a raw shader writes into the picture. */
function displayRgb(hex: number): Color {
  return new Color(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
}

function hexCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function canvasTexture(draw: (c: CanvasRenderingContext2D, size: number) => void): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context) {
    context.lineJoin = 'round';
    context.lineCap = 'round';
    draw(context, size);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Shock lines: short ink strokes bursting out all round, a clear hole in the middle for his face. */
function shockLinesTexture(): CanvasTexture {
  return canvasTexture((c, size) => {
    const mid = size / 2;
    c.strokeStyle = hexCss(ART.ink);
    const rng = new Rng(0x5c0c);
    for (let i = 0; i < 22; i += 1) {
      const a = (i / 22) * Math.PI * 2 + rng.range(-0.08, 0.08);
      const from = size * rng.range(0.31, 0.36);
      const to = size * rng.range(0.42, 0.49);
      c.lineWidth = size * rng.range(0.012, 0.024);
      c.beginPath();
      c.moveTo(mid + Math.cos(a) * from, mid + Math.sin(a) * from);
      c.lineTo(mid + Math.cos(a) * to, mid + Math.sin(a) * to);
      c.stroke();
    }
  });
}

/** The big sweat drop: pale blue, outlined, with a shine. */
function sweatDropTexture(): CanvasTexture {
  return canvasTexture((c, size) => {
    const mid = size / 2;
    c.beginPath();
    c.moveTo(mid, size * 0.08);
    c.bezierCurveTo(mid + size * 0.08, size * 0.3, mid + size * 0.3, size * 0.5, mid + size * 0.3, size * 0.66);
    c.arc(mid, size * 0.66, size * 0.3, 0, Math.PI);
    c.bezierCurveTo(mid - size * 0.3, size * 0.5, mid - size * 0.08, size * 0.3, mid, size * 0.08);
    c.closePath();
    c.fillStyle = hexCss(PALETTE.keebBubble);
    c.fill();
    c.lineWidth = size * 0.035;
    c.strokeStyle = hexCss(ART.ink);
    c.stroke();
    c.fillStyle = hexCss(PALETTE.blossomWhite);
    c.beginPath();
    c.ellipse(mid - size * 0.1, size * 0.62, size * 0.05, size * 0.1, 0.3, 0, Math.PI * 2);
    c.fill();
  });
}

/** A bonk: a yellow burst star with a white heart to it, outlined. No words. */
function bonkTexture(): CanvasTexture {
  return canvasTexture((c, size) => {
    const mid = size / 2;
    const burst = (outer: number, inner: number, points: number): void => {
      c.beginPath();
      for (let i = 0; i <= points * 2; i += 1) {
        const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
        const r = (i % 2 === 0 ? outer : inner) * size;
        if (i === 0) c.moveTo(mid + Math.cos(a) * r, mid + Math.sin(a) * r);
        else c.lineTo(mid + Math.cos(a) * r, mid + Math.sin(a) * r);
      }
      c.closePath();
    };
    burst(0.48, 0.28, 10);
    c.fillStyle = hexCss(PALETTE.keebSparkYellow);
    c.fill();
    c.lineWidth = size * 0.03;
    c.strokeStyle = hexCss(ART.ink);
    c.stroke();
    burst(0.26, 0.15, 10);
    c.fillStyle = hexCss(PALETTE.keebSparkFlash);
    c.fill();
  });
}
