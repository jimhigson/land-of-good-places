/**
 * The page half of `check:shadows-darken`: small scenes lit by the park's own
 * lights and shaders, drawn with their shadows and without, and read back.
 */
import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  IcosahedronGeometry,
  Mesh,
  NeutralToneMapping,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  Vector3,
  VSMShadowMap,
  WebGLRenderer,
  type Camera,
  type Light,
} from 'three';
import { toonMaterial } from '../../src/art/style/materials';
import { bulbLight, SPOT_HALF_ANGLE, SPOT_SHADOW_SIZE, SPOTS, spotShadowTargets, teachBulbLight } from '../../src/core/bulbLightShader';
import { BulbLight, shadowOnly } from '../../src/world/BulbLight';
import { FairyBulbs } from '../../src/world/FairyBulbs';

const SIZE = 160;
teachBulbLight();
const renderer = new WebGLRenderer({ canvas: Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }), antialias: false });
renderer.setSize(SIZE, SIZE, false);
renderer.toneMapping = NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = VSMShadowMap;
const ownShadows = renderer.shadowMap.render;

/** The same numbers every run. */
function dice(seed: number): (low?: number, high?: number) => number {
  let at = seed;
  return (low = 0, high = 1) => {
    at = (at + 0x6d2b79f5) | 0;
    let t = Math.imul(at ^ (at >>> 15), 1 | at);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return low + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (high - low);
  };
}

type Kind = 'sun' | 'night lights' | 'spotlights';
const KINDS: readonly Kind[] = ['sun', 'night lights', 'spotlights'];

/** A scene with the park's night lights in it, that can be drawn without some of its shadows. */
class Lit {
  readonly scene = new Scene();
  readonly sun = new DirectionalLight(0xffffff, 1);
  readonly bulbs: BulbLight;
  private without: ReadonlySet<Kind> = new Set();

  constructor(strings: readonly (readonly Vector3[])[], lanterns: readonly Vector3[]) {
    this.bulbs = new BulbLight(new FairyBulbs(strings.map((points) => ({ points, lights: 'colour and shadows' as const }))), lanterns, 0.3);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 60 });
    this.sun.shadow.mapSize.set(512, 512);
    this.sun.shadow.blurSamples = 10;
    this.sun.shadow.radius = 4;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target, new AmbientLight(0x8890b0, 0.7));
  }

  add(mesh: Mesh): Mesh {
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mesh;
  }

  /** After everything is in it: the last word on a shadow before the park is drawn. */
  ready(): void {
    const shadows = renderer.shadowMap;
    // Not the last scene's as well.
    shadows.render = ownShadows;
    this.bulbs.install(renderer, this.scene);
    const own = shadows.render;
    shadows.render = (lights: Light[], scene: Scene, camera: Camera): void => {
      own(lights, scene, camera);
      if (scene !== this.scene) return;
      if (this.without.has('night lights')) bulbLight.now.y = 0;
      if (this.without.has('spotlights')) for (const way of bulbLight.spotWay) way.w = 0;
    };
  }

  draw(camera: Camera, her: Vector3, extra: () => void, without: readonly Kind[]): Uint8Array {
    this.without = new Set(without);
    const strength = this.sun.shadow.intensity;
    if (this.without.has('sun')) this.sun.shadow.intensity = 0;
    // Three frames: the maps are drawn turn about, and a shadow melts in.
    for (let i = 0; i < 3; i += 1) {
      this.bulbs.update(1, her, i * 10);
      extra();
      bulbLight.now.z = i * 10;
      renderer.render(this.scene, camera);
    }
    const gl = renderer.getContext();
    const out = new Uint8Array(SIZE * SIZE * 4);
    gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, out);
    this.sun.shadow.intensity = strength;
    return out;
  }
}

export interface Trial {
  readonly kind: Kind;
  /** The most any channel of any pixel is brighter with this kind's shadows than without, of 255. */
  readonly brighter: number;
  readonly pixel: string;
  /** How many pixels these shadows darken. */
  readonly darker: number;
}

const flat = (size: number, colour: Color | number): Mesh => {
  const mesh = new Mesh(new PlaneGeometry(size, size), toonMaterial(colour));
  // flat-ok: a test scene of its own, on a flat floor
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
};

/** One made-up corner of the park at night. */
function corner(seed: number): Trial[] {
  const roll = dice(seed);
  const colour = (): Color => new Color().setHSL(roll(), roll(0.1, 0.9), roll(0.08, 0.7));
  const line = (y: number): Vector3[] => {
    const a = roll(0, 7), from = new Vector3(roll(-5, 5), y, roll(-5, 5));
    return Array.from({ length: 24 }, (_, i) => new Vector3(from.x + (i - 12) * 0.5 * Math.cos(a), y + 0.004 * (i - 12) ** 2, from.z + (i - 12) * 0.5 * Math.sin(a)));
  };
  const lit = new Lit([line(roll(1.6, 3)), line(roll(2.4, 4.5))], [new Vector3(roll(-3, 3), 4, roll(-3, 3)), new Vector3(roll(-6, 6), 4, roll(-6, 6))]);
  const stone = { STATUE_SPOTS: SPOTS };
  const spotted = <T extends Mesh>(mesh: T): T => {
    const material = mesh.material as ReturnType<typeof toonMaterial>;
    material.defines = { ...material.defines, ...stone };
    return mesh;
  };
  const ground = lit.add(flat(40, colour()));
  if (seed % 2) spotted(ground);
  for (let i = 0; i < 9; i += 1) {
    const mesh = lit.add(new Mesh(i % 2 ? new IcosahedronGeometry(roll(0.3, 1.1), 1) : new BoxGeometry(roll(0.2, 2), roll(0.4, 2.4), roll(0.2, 2)), toonMaterial(colour())));
    mesh.position.set(roll(-4, 4), roll(0.2, 1.4), roll(-4, 4));
    if (seed % 2) spotted(mesh);
  }
  lit.sun.color.setHSL(roll(), roll(0, 0.8), 0.6);
  lit.sun.intensity = roll(0.2, 2.2);
  lit.sun.position.set(roll(-15, 15), 25, roll(-15, 15));
  lit.sun.shadow.intensity = roll(0.4, 1);
  const lamp = new PointLight(new Color().setHSL(roll(0.05, 0.12), 0.9, 0.7), roll(4, 60), 20, 1.6);
  lamp.position.set(roll(-3, 3), 3.2, roll(-3, 3));
  lit.scene.add(lamp);
  const lights = Array.from({ length: SPOTS }, (_, i) => {
    const light = shadowOnly(`check-spot-${i}`, spotShadowTargets[i]!, SPOT_SHADOW_SIZE, 5, SPOT_HALF_ANGLE);
    const a = (i / SPOTS) * 6.28 + roll(0, 1);
    light.position.set(7 * Math.cos(a), 0.6, 7 * Math.sin(a));
    // flat-ok: a test scene of its own, on a flat floor
    const way = light.target.position.set(0, 1, 0).sub(light.position).normalize().clone();
    light.target.position.add(light.position);
    light.updateMatrixWorld();
    light.target.updateMatrixWorld();
    light.shadow.updateMatrices(light);
    bulbLight.spot[i]!.set(light.position.x, light.position.y, light.position.z, 0);
    bulbLight.spotWay[i]!.set(way.x, way.y, way.z, 0);
    bulbLight.spotMatrix[i]!.copy(light.shadow.matrix);
    return light;
  });
  const spots = (): void => {
    lights.forEach((light, i) => {
      bulbLight.spot[i]!.w = seed % 2 ? 1.7 : 0;
      bulbLight.spotWay[i]!.w = 1;
      if (seed % 2) lit.bulbs.alsoCast(light, true);
    });
  };
  lit.ready();
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(9, 11, 9);
  camera.lookAt(0, 0, 0);
  const her = new Vector3(roll(-2, 2), 0, roll(-2, 2));
  const drawn = lit.draw(camera, her, spots, []);
  return KINDS.filter((kind) => kind !== 'spotlights' || seed % 2).map((kind) => {
    const open = lit.draw(camera, her, spots, [kind]);
    let brighter = 0, darker = 0, at = 0;
    for (let i = 0; i < drawn.length; i += 1) {
      const d = drawn[i]! - open[i]!;
      if (d > brighter) { brighter = d; at = i - (i % 4); }
      if (d < -2) darker += 1;
    }
    return { kind, brighter, darker, pixel: `${open.slice(at, at + 3).join('/')} without, ${drawn.slice(at, at + 3).join('/')} with` };
  });
}

/**
 * A light with a board under it that shades all it lights, seen from under the board: how much of its shadow comes
 * or goes from one pixel (of `metres`) to the next along the ground, at most, and where.
 */
function edge(height: number, lamp: boolean): { step: number; at: number; deepest: number; metres: number } {
  const far = [0, 1, 2, 3].map((i) => new Vector3(60 + i * 9, 3, 60));
  const at = new Vector3(0, height, 0);
  const lit = new Lit([lamp ? [] : [at, at], ...far.map((one) => [one, one])], lamp ? [at] : []);
  lit.add(flat(80, 0xc0c0c0));
  // Two boards, one over the ground: the map must be shaded to its very edge, and past it.
  const board = lit.add(flat(60, 0xffffff));
  board.position.y = height - (lamp ? 1 : 0.4);
  board.receiveShadow = false;
  lit.sun.shadow.intensity = 0;
  lit.sun.position.set(0, 25, 0);
  lit.ready();
  const camera = new OrthographicCamera(-6, 6, 6, -6, 0.01, 20);
  camera.position.y = board.position.y - 0.2;
  camera.lookAt(0, 0, 0);
  const her = new Vector3(0, Math.max(0, height - 4), 0);
  const on = lit.draw(camera, her, () => {}, []), off = lit.draw(camera, her, () => {}, ['night lights']);
  const shade = (x: number, y: number): number => {
    const i = (y * SIZE + x) * 4;
    return 1 - (on[i]! + on[i + 1]! + on[i + 2]!) / Math.max(1, off[i]! + off[i + 1]! + off[i + 2]!);
  };
  let step = 0, where = 0, deepest = 0;
  const middle = SIZE / 2;
  for (let x = middle; x < SIZE - 1; x += 1) {
    deepest = Math.max(deepest, shade(x, middle));
    const d = Math.abs(shade(x + 1, middle) - shade(x, middle));
    if (d > step) { step = d; where = ((x - middle) * 12) / SIZE; }
  }
  return { step, at: where, deepest, metres: 12 / SIZE };
}

/** A lamp up on a platform, and the empty ground far below it: how much of a shadow falls there, of nothing. */
function empty(): number {
  const lit = new Lit([0, 1, 2, 3].map((i) => [new Vector3(60 + i * 9, 3, 60), new Vector3(60 + i * 9, 3, 60)]), [new Vector3(0, 11, 0)]);
  lit.add(flat(80, 0xc0c0c0));
  lit.sun.shadow.intensity = 0;
  lit.sun.position.set(0, 25, 0);
  lit.ready();
  const camera = new OrthographicCamera(-6, 6, 6, -6, 0.01, 20);
  camera.position.y = 8;
  camera.lookAt(0, 0, 0);
  const her = new Vector3(0, 7, 0);
  const on = lit.draw(camera, her, () => {}, []), off = lit.draw(camera, her, () => {}, ['night lights']);
  let most = 0;
  for (let i = 0; i < on.length; i += 1) most = Math.max(most, off[i]! - on[i]!);
  return most;
}

Object.assign(window, { shadowsDarken: { corner, edge, empty } });
