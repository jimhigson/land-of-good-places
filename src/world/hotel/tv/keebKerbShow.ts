import {
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  Shape,
  Vector2,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { PALETTE } from '../../../core/palette';
import { Rng } from '../../../core/mathUtils';
import { blob } from '../../../art/style/asset';
import { addOutline, disposeTree, softMaterial, toonMaterial } from '../../../art/style/materials';
import { createPet, type PetHandle } from '../../../art/models/pets';
import type { TvShow } from './shows';

/**
 * **"A Keeb-Kerb adventure show"** — Jim, 20 Dec 2026.
 *
 * Keeb-Kerb — the arcade game's hero, the Artist's own figure, the same one
 * she can keep as a pet (`createPet('keebKerb')`, whose body the hotel loads
 * with its rooms) — off on a little adventure in a candy-coloured land:
 *
 * 1. a stroll along the path through the meadow,
 * 2. three hops across the stepping stones over the stream,
 * 3. up the hill, where something is twinkling — a surprised face,
 * 4. a big gold star at the top, which pops up and spins,
 * 5. a happy bounce, close up, sparkles everywhere,
 * 6. and home again, the star bobbing over his head — round to the start.
 *
 * Built from primitives round the figure, in Keeb-Kerb's own colours
 * (`PALETTE.keeb*`). No text, nothing to read: the story is in what he does
 * and his face.
 */

/** The whole film, seconds; it loops. */
const FILM_SECONDS = 42;
/** Keeb-Kerb's height in this little world, metres — everything else is sized round him. */
const HERO_HEIGHT = 1;
/** Walking speed, metres a second, and strides a second. */
const WALK_SPEED = 1.15;
const STRIDES_PER_SECOND = 1.7;

const SKY = new Color(PALETTE.skyDayTop).lerp(new Color(PALETTE.skyDayBottom), 0.55).getHex();

/** The path, along +X: the meadow, the stream's stones, the foot of the hill and its top. */
const START_X = -15;
const STONES: readonly number[] = [-1.6, 0, 1.6];
const STREAM_HALF = 2.6;
const HILL_X = 10;
const HILL_RADIUS = 7;
const HILL_HEIGHT = 2.2;

/** The story's beats, seconds into the film. */
const BEAT = {
  stream: 10,
  stonesDone: 14.5,
  glint: 17,
  top: 24,
  popped: 26,
  homeward: 33,
} as const;

/** Where the hero's feet are at `x` along the path: the meadow is flat, the hill a smooth mound. */
function groundY(x: number): number {
  const d = Math.abs(x - HILL_X);
  if (d >= HILL_RADIUS) return 0;
  const k = 1 - d / HILL_RADIUS;
  return HILL_HEIGHT * k * k * (3 - 2 * k);
}

export function createKeebKerbShow(): TvShow {
  const scene = new Scene();
  scene.background = new Color(SKY);
  scene.fog = new Fog(SKY, 26, 60);
  scene.add(new HemisphereLight(PALETTE.ambientDay, PALETTE.grass, 1.6));
  const sun = new DirectionalLight(PALETTE.sunDay, 2.1);
  sun.position.set(-6, 14, 9);
  scene.add(sun, sun.target);

  const scenery = new Group();
  scene.add(scenery);
  const rng = new Rng(0x6b6b);

  // The meadow, and the path along it.
  const grass = new Mesh(new PlaneGeometry(90, 50), softMaterial(PALETTE.keebLeafLight));
  grass.rotation.x = -Math.PI / 2; // flat-ok: the cartoon's own flat scene, rendered into the TV's picture, never in the park
  scenery.add(grass);
  const path = new Mesh(new PlaneGeometry(HILL_X - START_X + 6, 1.5), toonMaterial(PALETTE.pathSand));
  path.rotation.x = -Math.PI / 2; // flat-ok: the cartoon's own flat scene
  path.position.set((START_X + HILL_X) / 2 - 3, 0.01, 0);
  scenery.add(path);

  // The stream across it, and its stepping stones.
  const water = new Mesh(new PlaneGeometry(STREAM_HALF * 2, 50), toonMaterial(PALETTE.keebBubble));
  water.rotation.x = -Math.PI / 2; // flat-ok: the cartoon's own flat scene
  water.position.y = 0.02;
  scenery.add(water);
  const stoneMaterial = toonMaterial(PALETTE.stonePinkLight);
  for (const x of STONES) {
    const stone = blob(0.55, stoneMaterial, [1, 0.32, 0.85]);
    stone.position.set(x, 0.05, 0);
    addOutline(stone, 0.02);
    scenery.add(stone);
  }

  // The hill, exactly the mound `groundY` walks on.
  const profile: Vector2[] = [];
  for (let i = 0; i <= 16; i += 1) {
    const r = (HILL_RADIUS * i) / 16;
    profile.push(new Vector2(r, groundY(HILL_X + r) + 0.015));
  }
  profile.reverse();
  const hill = new Mesh(new LatheGeometry(profile, 40), softMaterial(PALETTE.keebLeaf));
  hill.position.set(HILL_X, 0, 0);
  scenery.add(hill);

  // Candy trees, mushrooms and flowers along the way — away from the path.
  const trunk = toonMaterial(PALETTE.woodLight);
  const crowns = [PALETTE.keebCandyPink, PALETTE.keebLeafPale, PALETTE.keebBoingPale, PALETTE.markerLemon].map((c) => toonMaterial(c));
  for (let i = 0; i < 16; i += 1) {
    const x = START_X - 4 + rng.unit() * (HILL_X - START_X + 14);
    if (Math.abs(x) < STREAM_HALF + 0.8) continue;
    // Mostly behind the path: every camera stands on the near (+Z) side of it,
    // and a tree there walks into the lens. The few in front stand well back.
    const z = rng.unit() < 0.75 ? -(3 + rng.unit() * 9) : 10 + rng.unit() * 4;
    const tree = new Group();
    const stem = new Mesh(new CylinderGeometry(0.14, 0.2, 1.4, 10), trunk);
    stem.position.y = 0.7;
    const crown = blob(0.9 + rng.unit() * 0.5, crowns[i % crowns.length]!, [1, 0.9, 1]);
    crown.position.y = 1.9;
    addOutline(crown, 0.03);
    tree.add(stem, crown);
    tree.position.set(x, groundY(x) * 0.8, z);
    scenery.add(tree);
  }
  const capMaterial = toonMaterial(PALETTE.keebCandyPink);
  const stalkMaterial = toonMaterial(PALETTE.blossomWhite);
  for (let i = 0; i < 10; i += 1) {
    const x = START_X + rng.unit() * (HILL_X - START_X);
    if (Math.abs(x) < STREAM_HALF + 0.4) continue;
    // Behind the path, for the same reason as the trees (first cut: one filled the hill shot).
    const z = -(1.3 + rng.unit() * 2.5);
    const mushroom = new Group();
    const stalk = new Mesh(new CylinderGeometry(0.08, 0.1, 0.3, 8), stalkMaterial);
    stalk.position.y = 0.15;
    const cap = blob(0.24, capMaterial, [1, 0.6, 1]);
    cap.position.y = 0.32;
    addOutline(cap, 0.012);
    mushroom.add(stalk, cap);
    mushroom.position.set(x, groundY(x), z);
    scenery.add(mushroom);
  }

  // Clouds.
  const cloudMaterial = softMaterial(PALETTE.blossomWhite);
  for (let i = 0; i < 7; i += 1) {
    const cloud = new Group();
    for (let j = 0; j < 3; j += 1) cloud.add(blob(1.2 + j * 0.3, cloudMaterial, [1.4, 0.7, 1]).translateX(j * 1.4 - 1.4));
    cloud.position.set(-20 + i * 7 + rng.unit() * 3, 9 + rng.unit() * 4, -18 - rng.unit() * 8);
    scenery.add(cloud);
  }

  // The star on the hilltop: tucked into the grass until he arrives.
  const star = new Mesh(starGeometry(), toonMaterial(PALETTE.keebSparkYellow));
  addOutline(star, 0.03);
  scene.add(star);

  // Sparkles: little bright diamonds round the star.
  const SPARKS = 18;
  const sparkMaterial = new MeshBasicMaterial({ color: PALETTE.keebSparkPale, transparent: true, opacity: 0.9 });
  const sparks = new InstancedMesh(new ConeGeometry(0.07, 0.2, 4), sparkMaterial, SPARKS);
  scene.add(sparks);
  const sparkSeeds = Array.from({ length: SPARKS }, () => ({ a: rng.unit() * Math.PI * 2, r: 0.6 + rng.unit() * 1.2, h: rng.unit() * 1.4, s: 0.6 + rng.unit() }));

  // Keeb-Kerb.
  const hero: PetHandle = createPet('keebKerb');
  const heroScale = HERO_HEIGHT / Math.max(0.1, hero.height);
  hero.root.scale.setScalar(heroScale);
  scene.add(hero.root);

  const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 120);
  let clock = 0;
  let filmStart = 0;
  let stride = 0;

  /** Where he is along the path at `t` seconds into the film, and what he is doing. */
  const story = (t: number): { x: number; y: number; walking: boolean; face: 'neutral' | 'happy' | 'surprised'; turn: number } => {
    // Out: the meadow to the stream.
    if (t < BEAT.stream) {
      const x = START_X + (t / BEAT.stream) * (STONES[0]! - 1.4 - START_X);
      return { x, y: 0, walking: true, face: 'neutral', turn: Math.PI / 2 };
    }
    // Three hops, stone to stone, and one more to the far bank.
    if (t < BEAT.stonesDone) {
      const marks = [STONES[0]! - 1.4, ...STONES, STONES[STONES.length - 1]! + 1.4];
      const hopSeconds = (BEAT.stonesDone - BEAT.stream) / (marks.length - 1);
      const into = (t - BEAT.stream) / hopSeconds;
      const index = Math.min(marks.length - 2, Math.floor(into));
      const k = into - index;
      const air = smooth(Math.min(1, k / 0.75));
      const x = marks[index]! + (marks[index + 1]! - marks[index]!) * air;
      const onStone = index + 1 < marks.length - 1 ? 0.2 : 0;
      const lift = Math.sin(Math.min(1, k / 0.75) * Math.PI) * 0.7;
      return { x, y: lift + onStone * air, walking: false, face: 'happy', turn: Math.PI / 2 };
    }
    // Up the hill, slowing at the glint.
    if (t < BEAT.top) {
      const from = STONES[STONES.length - 1]! + 1.4;
      const k = (t - BEAT.stonesDone) / (BEAT.top - BEAT.stonesDone);
      const x = from + (HILL_X - 0.9 - from) * k;
      const face = t > BEAT.glint ? 'surprised' : 'neutral';
      return { x, y: groundY(x), walking: true, face, turn: Math.PI / 2 };
    }
    // At the top: the star pops, he bounces.
    if (t < BEAT.homeward) {
      const x = HILL_X - 0.9;
      const bounce = t > BEAT.popped ? Math.abs(Math.sin((t - BEAT.popped) * 5)) * 0.35 : 0;
      return { x, y: groundY(x) + bounce, walking: false, face: t > BEAT.popped ? 'happy' : 'surprised', turn: Math.PI / 2 };
    }
    // Home: back down the hill, the star over his head.
    const k = (t - BEAT.homeward) / (FILM_SECONDS - BEAT.homeward);
    const x = HILL_X - 0.9 - k * 6.5;
    return { x, y: groundY(x), walking: true, face: 'happy', turn: -Math.PI / 2 };
  };

  const pose = (): void => {
    const t = (clock - filmStart) % FILM_SECONDS;
    const now = story(t);
    hero.root.position.set(now.x, now.y, 0);
    hero.root.rotation.y = now.turn;
    hero.setExpression(now.face);
    hero.setWalkPhase(stride % 1, now.walking ? 1 : 0);
    hero.update?.(0, clock);

    // The star: in the grass, then up and spinning, then bobbing over his head on the way home.
    const top = new Vector3(HILL_X, groundY(HILL_X), 0);
    if (t < BEAT.popped - 0.6) {
      star.position.set(top.x, top.y + 0.15, top.z);
      star.scale.setScalar(0.55);
      star.rotation.set(-Math.PI / 2 + 0.25, 0, clock * 0.4);
    } else if (t < BEAT.homeward) {
      const k = smooth(Math.min(1, (t - BEAT.popped + 0.6) / 1.2));
      star.position.set(top.x, top.y + 0.15 + k * 1.6 + Math.sin(clock * 2) * 0.08, top.z);
      star.scale.setScalar(0.55 + k * 0.35);
      star.rotation.set(0, clock * 2.4, 0);
    } else {
      star.position.set(now.x, now.y + HERO_HEIGHT + 0.75 + Math.sin(clock * 2.6) * 0.1, 0);
      star.scale.setScalar(0.6);
      star.rotation.set(0, clock * 1.8, 0);
    }

    // Sparkles round the star once it is found, and a twinkle before.
    const shown = t > BEAT.glint ? (t > BEAT.popped ? 1 : 0.35) : 0;
    for (let i = 0; i < SPARKS; i += 1) {
      const seed = sparkSeeds[i]!;
      const twinkle = Math.max(0, Math.sin(clock * 3 * seed.s + seed.a));
      const scale = shown * twinkle;
      SPARK_Q.setFromAxisAngle(UP, clock * seed.s);
      SPARK_P.set(star.position.x + Math.cos(seed.a + clock * 0.5) * seed.r, star.position.y - 0.4 + seed.h, Math.sin(seed.a + clock * 0.5) * seed.r);
      SPARK_S.setScalar(Math.max(0.0001, scale));
      SPARK_M.compose(SPARK_P, SPARK_Q, SPARK_S);
      sparks.setMatrixAt(i, SPARK_M);
    }
    sparks.instanceMatrix.needsUpdate = true;

    shoot(t, now.x, now.y);
  };

  /** The camera, shot by shot. */
  const shoot = (t: number, x: number, y: number): void => {
    let eye: Vector3;
    let at: Vector3;
    let fov = 40;
    if (t < 5) {
      // Wide: the land ahead of him — the stream, the hill — and him setting off.
      eye = new Vector3(x - 2.5 + t * 0.3, 3.4, 8.5);
      at = new Vector3(x + 4.5, 0.7, 0);
      fov = 44;
    } else if (t < BEAT.stream) {
      // Ahead of him and to the side, walking towards us: his face.
      eye = new Vector3(x + 3.2, 1.25, 3.4);
      at = new Vector3(x + 0.4, 0.55, 0);
    } else if (t < BEAT.stonesDone) {
      // Low over the water, the hops side-on.
      eye = new Vector3(0, 0.7, 6.4);
      at = new Vector3(x * 0.6, 0.6, 0);
    } else if (t < BEAT.top) {
      // Just ahead of him up the hill, so his face fills the frame — then the surprise.
      eye = new Vector3(x + 2.6, y + 1.15, 1.9);
      at = new Vector3(x + 0.2, y + 0.6, 0);
    } else if (t < BEAT.homeward) {
      // Round him and the star, slowly, close.
      const a = (t - BEAT.top) * 0.18 + 0.6;
      eye = new Vector3(HILL_X - 0.5 + Math.sin(a) * 4.8, groundY(HILL_X) + 1.6, Math.cos(a) * 4.8);
      at = new Vector3(HILL_X - 0.45, groundY(HILL_X) + 1.25, 0);
      fov = 44;
    } else {
      // Walking home with his star, the hill behind him.
      eye = new Vector3(x - 2.4, y + 1.5, 3.6);
      at = new Vector3(x, y + 1.0, 0);
      fov = 42;
    }
    camera.position.copy(eye);
    camera.lookAt(at);
    camera.fov = fov;
  };

  const advance = (dt: number): void => {
    clock += dt;
    stride += dt * STRIDES_PER_SECOND * (WALK_SPEED / 1.15);
    hero.update?.(dt, clock);
  };

  return {
    id: 'keebKerb',
    // Mid-hop over the stream: the show at its most him.
    posterAt: BEAT.stream + 1.2,
    advance,
    draw(renderer: WebGLRenderer, target: WebGLRenderTarget): void {
      pose();
      camera.aspect = target.width / Math.max(1, target.height);
      camera.updateProjectionMatrix();
      renderer.setRenderTarget(target);
      renderer.setClearColor(SKY, 1);
      renderer.clear(true, true, true);
      renderer.render(scene, camera);
    },
    warm(renderer: WebGLRenderer, target: WebGLRenderTarget): Promise<void> {
      pose();
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      try {
        return renderer.compileAsync(scene, camera).then(() => undefined);
      } finally {
        renderer.setRenderTarget(previous);
      }
    },
    // Subtitled in the next slice of Jim's 20 Dec feedback.
    subtitle: () => null,
    rewind(): void {
      filmStart = clock;
    },
    dispose(): void {
      hero.dispose?.();
      scene.remove(hero.root);
      disposeTree(scene);
      sparkMaterial.dispose();
      sparks.dispose();
    },
  };
}

const UP = new Vector3(0, 1, 0); // flat-ok: the cartoon's own flat scene, whose ground is its y = 0 plane, not the planet
const SPARK_Q = new Quaternion();
const SPARK_P = new Vector3();
const SPARK_S = new Vector3();
const SPARK_M = new Matrix4();

function smooth(k: number): number {
  const t = Math.min(1, Math.max(0, k));
  return t * t * (3 - 2 * t);
}

/** A fat five-pointed star, its points rounded by a bevel — a toy, not a badge. */
function starGeometry(): ExtrudeGeometry {
  const shape = new Shape();
  const outer = 0.62;
  const inner = 0.3;
  for (let i = 0; i <= 10; i += 1) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outer : inner;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const geometry = new ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 3 });
  geometry.center();
  return geometry;
}
