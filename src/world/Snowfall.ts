import {
  type Camera,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import { GROUND_SPHERE_RADIUS } from './parkSize';
import { Rng } from '../core/mathUtils';
import { CULLS_ITSELF } from './cullSquares';
import { notToon } from '../art/style/notToon';

/**
 * **It snows in the park**, all the time at Christmas (Jim, 25 Dec 2026: *"it
 * should be snowing ... either a shader or simple particles"*) and now and then
 * all year (`weather/weather.ts`).
 *
 * One draw call of {@link FLAKES} soft white discs, and nothing on the CPU but
 * a few uniforms a frame. Every flake's place is worked out in the vertex
 * shader from the clock:
 *
 * - **It falls towards the planet.** A flake has a column, a direction out from
 *   the planet's centre, and a height that runs down that column. So snow falls
 *   straight down on her wherever in the park she stands.
 * - **The snow follows the camera without moving with it.** The columns are a
 *   pattern that repeats every {@link ACROSS} metres, and heights one that
 *   repeats every {@link TALL}, and each flake is drawn at the repeat nearest
 *   the middle of the view. Walking goes past flakes; it never drags them along.
 *
 * And every so often **one big flake tumbles by close to the camera** (Jim, the
 * same day: *"with detailed hexagonal-based rendering"*): one six-armed crystal
 * grown in its own shader, a different one each time, over the edge of the view.
 *
 * It is a root of the garden's space, so no room ever has it, and it thins to
 * nothing as the ferris wheel's sky goes to space.
 */

const FLAKES = 6000;
/** How far across the snow round the middle of the view is, metres. */
const ACROSS = 50;
/** And how tall. */
const TALL = 28;
/**
 * How far in front of the camera the snow is centred, metres, over the tangent
 * of half its angle of view: the follow camera stands 90 m back with a long
 * lens, so its snow falls round her, and a ride's wide one has it close by.
 */
const AHEAD = 7.2;
/** Nearer the eye than this there are no flakes, so none fills the screen or drifts through a cabin she is sat in. */
const NEAR = 5;

const VERTEX = /* glsl */ `
  uniform float uTime;
  uniform vec3 uMiddle;
  uniform float uMany;
  attribute vec4 aFlake; // place across x, across z, up; and its own number, 0..1
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    vUv = uv;
    float own = aFlake.w;
    float t = uTime;

    // The middle of the view, as a height over the planet and the place on the ground under it.
    vec3 fromCentre = uMiddle + vec3(0.0, PLANET, 0.0);
    float middleUp = length(fromCentre) - PLANET;
    vec2 middle = uMiddle.xz * PLANET / (PLANET + middleUp);

    // Its column: the repeat of its place nearest that, with a slow drift.
    vec2 across = aFlake.xy * ACROSS;
    across += vec2(sin(t * (0.5 + own * 0.5) + own * 40.0), cos(t * (0.4 + own * 0.6) + own * 70.0)) * 0.55;
    across += vec2(0.35, 0.2) * t;
    vec2 column = middle + mod(across - middle + 0.5 * ACROSS, ACROSS) - 0.5 * ACROSS;

    // Its height over the planet, falling, round the middle's own.
    float fall = aFlake.z * TALL - t * (1.3 + own * 0.9);
    float up = middleUp + mod(fall - middleUp + 0.5 * TALL, TALL) - 0.5 * TALL;

    // Out along that column from the planet's centre.
    float y = sqrt(max(1.0, PLANET * PLANET - dot(column, column)));
    vec3 world = vec3(column.x, y, column.y) * ((PLANET + up) / PLANET) - vec3(0.0, PLANET, 0.0);

    vec4 seen = viewMatrix * vec4(world, 1.0);
    float away = -seen.z;
    // Soft at every edge of the pattern, so no flake is seen to jump to its next repeat.
    vec3 edge = abs(vec3(column - middle, up - middleUp)) / vec3(0.5 * ACROSS, 0.5 * ACROSS, 0.5 * TALL);
    float rim = max(edge.x, max(edge.y, edge.z));
    vAlpha = (1.0 - smoothstep(0.75, 1.0, rim)) * smoothstep(NEAR, NEAR + 2.5, away);

    seen.xy += position.xy * (0.1 + 0.08 * own);
    gl_Position = projectionMatrix * seen;
    // As it comes on, more flakes rather than fainter ones. One not to be seen is not drawn at all.
    if (vAlpha <= 0.0 || own > uMany) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uAmount;
  uniform float uLight;
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.45, 1.0, r)) * vAlpha * uAmount;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vec3(0.97, 0.98, 1.0) * uLight, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** How often the one big flake goes by, seconds: once in each of these, at a different moment each time. */
const BIG_EVERY = 24;
/** And how long it takes to cross the corner of the view. */
const BIG_CROSSES = 5.5;

const BIG_VERTEX = /* glsl */ `
  uniform float uAlong; // 0..1 across the view; anything else is nowhere
  uniform float uOwn;   // this flake's own number, 0..1
  varying vec2 vAt;
  varying float vGlint;

  void main() {
    vAt = position.xy * 2.0;
    if (uAlong <= 0.0 || uAlong >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    // Tumbling: turned on its own middle, then tipped about a slanted axis.
    float turn = uOwn * 6.28 + uAlong * (2.0 + 2.0 * uOwn);
    float tip = 0.75 * sin(uAlong * 7.0 + uOwn * 9.0);
    float lean = 0.6 * cos(uAlong * 5.0 + uOwn * 5.0);
    vec2 flat2 = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * vAt;
    vec3 tipped = vec3(flat2.x * cos(lean), flat2.y * cos(tip), flat2.x * sin(lean) + flat2.y * sin(tip));
    vGlint = 0.5 + 0.5 * sin(tip * 3.0 + lean * 4.0);

    // In from the top and out at one side, so it never crosses the middle, where she is.
    float side = fract(uOwn * 7.0) < 0.5 ? -1.0 : 1.0;
    float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
    vec2 from = vec2(side * aspect * (0.1 + 0.35 * fract(uOwn * 13.0)), 1.4);
    vec2 to = vec2(side * (aspect + 0.4), -0.35 - 0.4 * fract(uOwn * 31.0));
    vec2 middle = mix(from, to, uAlong);
    middle.x += side * 0.1 * sin(uAlong * 9.0);
    float size = 0.27 + 0.08 * fract(uOwn * 17.0);
    // A little perspective, so the near edge of it is the bigger one.
    vec2 screen = middle + tipped.xy * size * (1.0 + 0.25 * tipped.z);
    gl_Position = vec4(screen.x / aspect, screen.y, 0.0, 1.0);
  }
`;

const BIG_FRAGMENT = /* glsl */ `
  uniform float uOwn;
  uniform float uAmount;
  uniform float uLight;
  varying vec2 vAt;
  varying float vGlint;

  float own(float n) { return fract(sin((uOwn + 1.7) * (n * 12.9898 + 4.1)) * 43758.5453); }

  /** How far p is from the line a..b, less its thickness, which tapers to half at b. */
  float twig(vec2 p, vec2 a, vec2 b, float thick) {
    vec2 ab = b - a;
    float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
    return length(p - a - ab * t) - thick * (1.0 - 0.5 * t);
  }
  /** A six-sided plate of this size, for p folded into one twelfth. */
  float plate(vec2 p, float size) { return p.x - size; }

  void main() {
    float r = length(vAt);
    if (r > 1.0) discard;
    // One arm, mirrored down its middle, stands for all six.
    float sixth = 1.0471975512;
    float a = atan(vAt.y, vAt.x);
    a = abs(mod(a + 0.5 * sixth, sixth) - 0.5 * sixth);
    vec2 p = r * vec2(cos(a), sin(a));

    float reach = 0.86 + 0.08 * own(1.0);
    float d = twig(p, vec2(0.0), vec2(reach, 0.0), 0.034);
    // Its branches, each its own length, all at sixty degrees as ice grows them.
    vec2 slant = vec2(0.5, 0.8660254);
    for (int i = 0; i < 5; i++) {
      float n = float(i);
      float at = 0.24 + 0.135 * n + 0.04 * (own(n + 2.0) - 0.5);
      float long_ = (0.1 + 0.26 * own(n + 9.0)) * (1.0 - 0.55 * at);
      vec2 root = vec2(at, 0.0);
      d = min(d, twig(p, root, root + slant * long_, 0.022));
      // And twigs on the longer of those, running along the arm.
      vec2 knee = root + slant * long_ * 0.6;
      if (own(n + 20.0) > 0.45) d = min(d, twig(p, knee, knee + vec2(long_ * 0.45, 0.0), 0.014));
    }
    // The plate in the middle, with a ring cut in it, and a little one at each tip.
    float heart = 0.13 + 0.12 * own(30.0);
    float ring = abs(plate(p, heart * 0.62)) - 0.012;
    float middle = max(plate(p, heart), -ring);
    d = min(d, middle);
    vec2 tip = abs(p - vec2(reach - 0.03, 0.0));
    d = min(d, max(tip.x * 0.8660254 + tip.y * 0.5, tip.y) - (0.03 + 0.045 * own(31.0)));

    float soft = fwidth(d) + 0.002;
    float ice = 1.0 - smoothstep(-soft, soft, d);
    // A thin blue line round the ice, so it shows against snow as well as against sky.
    float line = 1.0 - smoothstep(0.012 - soft, 0.012 + soft, d);
    if (line < 0.01) discard;
    float ridge = clamp(-d / 0.03, 0.0, 1.0);
    vec3 colour = mix(vec3(0.30, 0.48, 0.78), mix(vec3(0.66, 0.82, 0.97), vec3(1.0), ridge), ice);
    colour += 0.25 * vGlint * ridge * ice;
    float a0 = line * mix(0.6, 0.55 + 0.25 * ridge, ice) * uAmount;
    gl_FragColor = vec4(colour * uLight, a0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const defined = (metres: number): string => metres.toFixed(3);
const fraction = (n: number): number => n - Math.floor(n);

/** **The middle of a camera's view**, which what falls is centred on: see {@link AHEAD}. */
export function middleOfView(camera: Camera, target: Vector3): Vector3 {
  camera.getWorldDirection(target).multiplyScalar(Math.min(100, AHEAD * camera.projectionMatrix.elements[5]!));
  target.x += camera.matrixWorld.elements[12]!;
  target.y += camera.matrixWorld.elements[13]!;
  target.z += camera.matrixWorld.elements[14]!;
  return target;
}

export class Snowfall {
  readonly group = new Group();

  /** How much snow is falling now, 0..1. */
  falling = 0;

  private readonly bigUniforms = { uAlong: { value: -1 }, uOwn: { value: 0 }, uAmount: { value: 1 }, uLight: { value: 1 } };
  private readonly bigQuad = new PlaneGeometry(1, 1);
  private readonly bigMaterial: ShaderMaterial;
  private readonly geometry = new InstancedBufferGeometry();
  private readonly material: ShaderMaterial;
  private readonly middle = new Vector3();
  private readonly big: Mesh;
  private readonly flakes: Mesh;
  private readonly uniforms = {
    uTime: { value: 0 },
    uMiddle: { value: this.middle },
    uAmount: { value: 1 },
    uMany: { value: 1 },
    uLight: { value: 1 },
  };

  constructor() {
    this.group.name = 'snowfall';
    // Or `itemCull` files it at the park's centre, and it stops snowing whenever that is off the screen.
    this.group.userData[CULLS_ITSELF] = 'snow: placed round the camera by its own shader';
    const quad = new PlaneGeometry(1, 1);
    this.geometry.setIndex(quad.getIndex());
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setAttribute('uv', quad.getAttribute('uv'));
    const rng = new Rng(0x5e0f1);
    const flakes = new Float32Array(FLAKES * 4);
    for (let i = 0; i < flakes.length; i += 1) flakes[i] = rng.unit();
    this.geometry.setAttribute('aFlake', new InstancedBufferAttribute(flakes, 4));
    this.geometry.instanceCount = FLAKES;

    this.material = notToon('spark', new ShaderMaterial({
      name: 'snowfall',
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: this.uniforms,
      defines: { ACROSS: defined(ACROSS), TALL: defined(TALL), NEAR: defined(NEAR), PLANET: defined(GROUND_SPHERE_RADIUS) },
      transparent: true,
      depthWrite: false,
    }));
    const mesh = new Mesh(this.geometry, this.material);
    mesh.name = 'snowflakes';
    // Its flakes are wherever the camera is; there is no box to cull by.
    mesh.frustumCulled = false;
    // The view's own middle, from whichever camera is drawing: the follow
    // camera, a ride's, or `/view`'s.
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      middleOfView(camera, this.middle);
    };
    // After the park's other see-through things: it is in front of nearly all of them.
    mesh.renderOrder = 5;
    this.group.add(mesh);
    this.flakes = mesh;

    // The big one is always there while it snows, off the edge of the view between
    // times: its shader is made ready with everybody else's, before play.
    this.bigMaterial = notToon('spark', new ShaderMaterial({
      name: 'snowflake',
      vertexShader: BIG_VERTEX,
      fragmentShader: BIG_FRAGMENT,
      uniforms: this.bigUniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: DoubleSide,
    }));
    const big = new Mesh(this.bigQuad, this.bigMaterial);
    big.name = 'big-snowflake';
    big.frustumCulled = false;
    big.renderOrder = 6;
    this.group.add(big);
    this.big = big;
  }

  /** `snow` is the weather's, 0..1; `night` and `space` are the sky's own (`DayNight`). */
  update(elapsed: number, snow: number, night: number, space: number): void {
    const here = 1 - Math.min(1, space * 2.5);
    this.falling = snow * here;
    const amount = 0.92 * here;
    // Never the group's: hidden, it would be out of the scene, and the boot's shader warm-up would miss it (as the rain).
    this.flakes.visible = this.big.visible = snow > 0.005 && amount > 0.01;
    if (!this.flakes.visible) return;
    this.uniforms.uMany.value = snow;
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uAmount.value = amount;
    this.uniforms.uLight.value = 1 - 0.45 * night;

    const pass = Math.floor(elapsed / BIG_EVERY);
    const waits = fraction(pass * 0.381966 + 0.2) * (BIG_EVERY - BIG_CROSSES);
    this.bigUniforms.uAlong.value = (elapsed - pass * BIG_EVERY - waits) / BIG_CROSSES;
    this.bigUniforms.uOwn.value = fraction(pass * 0.618034 + 0.31);
    this.bigUniforms.uAmount.value = amount * snow;
    this.bigUniforms.uLight.value = this.uniforms.uLight.value;
  }

  dispose(): void {
    this.geometry.dispose();
    this.bigQuad.dispose();
    this.bigMaterial.dispose();
    this.material.dispose();
  }
}
