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
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  Vector3,
  ShaderChunk,
  VSMShadowMap,
  WebGLRenderer,
  type Camera,
  type Light,
} from 'three';
import { ART } from '../../src/art/style/artPalette';
import { toonMaterial } from '../../src/art/style/materials';
import { bulbLight, SPOT_HALF_ANGLE, SPOT_SHADOW_SIZE, SPOTS, spotShadowTargets } from '../../src/core/bulbLightShader';
import { streetLamps, teachLight } from '../../src/core/oneLight';
import { BulbLight, shadowOnly } from '../../src/world/BulbLight';
import { FairyBulbs } from '../../src/world/FairyBulbs';
import { SKY_KEYS } from '../../src/world/DayNight';
import { castLampShadows } from '../../src/world/lampShadows';
import { PALETTE } from '../../src/core/palette';

const SIZE = 160;
teachLight();
// The controls: a shadow that is lighter than what is round it, each the one kind's own fault.
const FAULTS = {
  sun: ['lights_fragment_begin', 'float deep = (1.0 - now)', 'now = open + 0.15 * oneStrong * oneShadow;\n  float deep = (1.0 - now)'],
  figures: ['aomap_fragment', 'gets = sqrt(pastFigures(', 'gets = 2.0 * gets - sqrt(pastFigures('],
  spotlights: ['lights_fragment_end', 'reflectedLight.directDiffuse -= spotWas;\n    shadowTook', 'reflectedLight.directDiffuse += 3.0 * spotWas;\n    shadowTook'],
} as const;
const fault = FAULTS[new URLSearchParams(location.search).get('fault') as keyof typeof FAULTS];
if (fault) {
  const [chunk, sound, wrong] = fault, was = ShaderChunk[chunk];
  if (!was.includes(sound)) throw new Error(`shadowsDarkenPage: the shaders no longer say ${sound}`);
  ShaderChunk[chunk] = was.replace(sound, wrong);
}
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

/** `figures`: hers and other children's, in the light of the street lamps. */
type Kind = 'sun' | 'figures' | 'spotlights';
const KINDS: readonly Kind[] = ['sun', 'figures', 'spotlights'];

/** A scene with the park's night lights in it, that can be drawn without some of its shadows. */
class Lit {
  readonly scene = new Scene();
  readonly sun = new DirectionalLight(0xffffff, 1);
  readonly bulbs: BulbLight;
  /** How many shadows its figures have. */
  figures = 0;
  private without: ReadonlySet<Kind> = new Set();

  constructor(strings: readonly (readonly Vector3[])[], lanterns: readonly Vector3[]) {
    this.bulbs = new BulbLight(new FairyBulbs(strings.map((points) => ({ points, lights: true as const }))), lanterns);
    this.bulbs.lamps = 1;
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
      streetLamps.now.y = this.without.has('figures') ? 0 : this.figures;
      if (this.without.has('spotlights')) for (const way of bulbLight.spotWay) way.w = 0;
    };
  }

  draw(camera: Camera, extra: () => void, without: readonly Kind[]): Uint8Array {
    this.without = new Set(without);
    const strength = this.sun.shadow.intensity;
    if (this.without.has('sun')) this.sun.shadow.intensity = 0;
    // Three frames: the maps are drawn turn about.
    for (let i = 0; i < 3; i += 1) {
      this.bulbs.update(1, i * 10);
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
  /** The most any patch of two pixels by two is brighter, as an eye has it, with this kind's shadows than without, of 255: a step's edge a pixel over is no light. */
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

/** How bright a pixel is to the eye, all its colours together. */
const brightness = (of: Uint8Array, i: number): number => 0.2126 * of[i]! + 0.7152 * of[i + 1]! + 0.0722 * of[i + 2]!;

const STONES = [ART.statueStone, ART.statueStoneLight, ART.statueStoneMid, ART.statueStoneDeep, ART.statueStoneDark, PALETTE.stonePink, PALETTE.stonePinkLight, PALETTE.stonePinkDark];

/** One made-up corner of the park at night. */
function corner(seed: number): Trial[] {
  const roll = dice(seed);
  const colour = (): Color => new Color().setHSL(roll(), roll(0.1, 0.9), roll(0.08, 0.7));
  const line = (y: number): Vector3[] => {
    const a = roll(0, 7), from = new Vector3(roll(-5, 5), y, roll(-5, 5));
    return Array.from({ length: 24 }, (_, i) => new Vector3(from.x + (i - 12) * 0.5 * Math.cos(a), y + 0.004 * (i - 12) ** 2, from.z + (i - 12) * 0.5 * Math.sin(a)));
  };
  // The spotlights shine on the statue and its fountain, and nothing else is made of stone that knows them.
  const paint = (): Color => (seed % 2 ? new Color(STONES[Math.floor(roll(0, STONES.length))]) : colour());
  const lamps = [new Vector3(roll(-3, 3), 4, roll(-3, 3)), new Vector3(roll(-6, 6), 4, roll(-6, 6))];
  // Half of them have street lamps only: beside strings of bulbs, a pool of theirs is as light as it gets with a child in the way or without.
  const strings = [line(roll(1.6, 3)), line(roll(2.4, 4.5))];
  const lit = new Lit(seed % 2 ? strings : strings.map((points) => points.map((p) => p.setX(p.x + 200))), lamps);
  const stone = { STATUE_SPOTS: SPOTS };
  const spotted = <T extends Mesh>(mesh: T): T => {
    const material = mesh.material as ReturnType<typeof toonMaterial>;
    material.defines = { ...material.defines, ...stone };
    return mesh;
  };
  const ground = lit.add(flat(40, paint()));
  if (seed % 2) spotted(ground);
  const under = ground.material as ReturnType<typeof toonMaterial>;
  under.defines = { ...under.defines, LAMP_FIGURES: '' };
  for (let i = 0; i < 9; i += 1) {
    const mesh = lit.add(new Mesh(i % 2 ? new IcosahedronGeometry(roll(0.3, 1.1), 1) : new BoxGeometry(roll(0.2, 2), roll(0.4, 2.4), roll(0.2, 2)), toonMaterial(paint())));
    mesh.position.set(roll(-4, 4), roll(0.2, 1.4), roll(-4, 4));
    if (seed % 2) spotted(mesh);
  }
  // As the park's own is at some time of its day.
  lit.sun.color.set(SKY_KEYS[Math.floor(roll(0, SKY_KEYS.length))]!.sun);
  lit.sun.intensity = roll(0.2, 2.2);
  lit.sun.position.set(roll(-15, 15), 25, roll(-15, 15));
  lit.sun.shadow.intensity = roll(0.4, 1);
  const lamp = new PointLight(new Color().setHSL(roll(0.05, 0.12), 0.9, 0.7), seed % 2 ? roll(4, 60) : 0, 20, 1.6);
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
  const [her, ...others] = Array.from({ length: 4 }, () => ({ at: new Vector3(roll(-3, 3), 0, roll(-3, 3)), size: roll(0.5, 1) }));
  castLampShadows(lamps, her!.at, [her!, ...others]);
  lit.figures = streetLamps.now.y;
  const drawn = lit.draw(camera, spots, []);
  return KINDS.filter((kind) => kind !== 'spotlights' || seed % 2).map((kind) => {
    const open = lit.draw(camera, spots, [kind]);
    const by = (i: number): number => (i < drawn.length ? brightness(drawn, i) - brightness(open, i) : 0);
    let brighter = 0, darker = 0, at = 0;
    for (let i = 0; i < drawn.length; i += 4) {
      const d = by(i), patch = Math.min(d, by(i + 4), by(i + SIZE * 4), by(i + SIZE * 4 + 4));
      if (patch > brighter) { brighter = patch; at = i; }
      if (d < -2) darker += 1;
    }
    return { kind, brighter, darker, pixel: `${open.slice(at, at + 3).join('/')} without, ${drawn.slice(at, at + 3).join('/')} with` };
  });
}

Object.assign(window, { shadowsDarken: { corner } });
