import {
  Color,
  DataTexture,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
  Vector3,
  type Object3D,
} from 'three';
import { notToon } from '../../art/style/notToon';
import { Rng } from '../../core/mathUtils';
import { WIND_ALONG } from '../bowColour';
import { CULLS_ITSELF } from '../cullSquares';
import { GROUND_SPHERE_RADIUS } from '../parkSize';
import { middleOfView } from '../Snowfall';

/**
 * **Pollen on the night air** (Jim, 26 Dec 2026): a few soft pale motes that
 * sink slowly and sway along on the wind the mist goes by.
 *
 * Not fireflies (`Fireflies.ts`): these are tiny and dull, never shine and
 * never blink. Not snow either: there are few of them, and they go along more
 * than down. Near a lamp or a string of bulbs one takes a little of its colour,
 * out of {@link Pollen.lightsFrom}, a small picture of the park's lights from above.
 *
 * One draw placed by its own shader from the clock, as the rain is: a pattern
 * that stays where it is in the park while the camera moves past it.
 */
const MOTES = 340;
const ACROSS = 46;
const TALL = 15;
/** Nearer the eye than this there are none: on a ride one would be a blob. */
const NEAR = 2.2;

/** The lights' picture: this many squares each way, of this many metres, the park's middle in its own. */
const LIT_CELLS = 128;
const LIT_CELL = 2;
/** How far a light reaches a mote, metres. */
const LIT_REACH = 4.5;

const VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uAmount;
  uniform vec3 uMiddle;
  uniform sampler2D uLit;
  attribute vec4 aMote;
  varying vec2 vAt;
  varying vec3 vColour;
  varying float vAlpha;

  void main() {
    float own = aMote.w;
    vAt = position.xy * 2.0;

    vec3 fromCentre = uMiddle + vec3(0.0, PLANET, 0.0);
    float middleUp = length(fromCentre) - PLANET;
    vec2 middle = uMiddle.xz * PLANET / (PLANET + middleUp);

    // Along on the wind, each a little slower or faster, and swaying as it goes.
    float turn = uTime * (0.35 + 0.3 * own) + aMote.x * 40.0;
    vec2 column = aMote.xy * ACROSS + ${WIND_ALONG} * uTime * (0.28 + 0.2 * aMote.z);
    column = middle + mod(column - middle + 0.5 * ACROSS, ACROSS) - 0.5 * ACROSS;
    vec2 swayed = column + vec2(sin(turn), cos(turn * 0.83 + own * 6.0)) * (0.35 + 0.3 * own);
    float fall = aMote.z * TALL - uTime * (0.16 + 0.12 * own);
    float up = middleUp + mod(fall - middleUp + 0.5 * TALL, TALL) - 0.5 * TALL;
    up += 0.16 * sin(turn * 1.7);

    vec3 out_ = vec3(swayed.x, sqrt(max(1.0, PLANET * PLANET - dot(swayed, swayed))), swayed.y) / PLANET;
    vec4 seen = viewMatrix * vec4(out_ * (PLANET + up) - vec3(0.0, PLANET, 0.0), 1.0);
    float away = -seen.z;

    vec3 edge = abs(vec3(column - middle, up - middleUp)) / vec3(0.5 * ACROSS, 0.5 * ACROSS, 0.5 * TALL);
    float rim = max(edge.x, max(edge.y, edge.z));
    vAlpha = (1.0 - smoothstep(0.7, 0.95, rim)) * smoothstep(NEAR, NEAR + 2.0, away);
    // As it gets dark more of them come out, each quite gently.
    vAlpha *= smoothstep(own, own + 0.25, uAmount * 1.25);

    vec4 lit = textureLod(uLit, swayed / (LIT_CELLS * LIT_CELL) + 0.5, 0.0);
    vColour = mix(vec3(0.50, 0.46, 0.20), lit.rgb, 0.7 * lit.a) * (1.0 + 0.7 * lit.a);
    vAlpha *= 0.62 + 0.3 * lit.a;

    // Never smaller than a soft pixel or two, however far the lens stands back.
    float size = max(0.055 + 0.035 * own, away * 0.0022 / projectionMatrix[1][1]);
    seen.xy += position.xy * 2.0 * size;
    gl_Position = projectionMatrix * seen;
    if (vAlpha <= 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec2 vAt;
  varying vec3 vColour;
  varying float vAlpha;

  void main() {
    float a = vAlpha * smoothstep(1.0, 0.1, length(vAt));
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColour, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const metres = (value: number): string => value.toFixed(3);

export class Pollen {
  readonly group = new Group();
  private readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly lit = new DataTexture(new Uint8Array(LIT_CELLS * LIT_CELLS * 4), LIT_CELLS, LIT_CELLS, RGBAFormat);
  private readonly uniforms = { uTime: { value: 0 }, uAmount: { value: 0 }, uMiddle: { value: new Vector3() }, uLit: { value: this.lit } };

  constructor() {
    this.group.name = 'pollen';
    this.group.userData[CULLS_ITSELF] = 'pollen: placed round the camera by its own shader';
    this.lit.minFilter = this.lit.magFilter = LinearFilter;
    this.lit.needsUpdate = true;
    const quad = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(quad.getIndex());
    geometry.setAttribute('position', quad.getAttribute('position'));
    const rng = new Rng(0x9011e4);
    const own = new Float32Array(MOTES * 4);
    for (let i = 0; i < own.length; i += 1) own[i] = rng.unit();
    geometry.setAttribute('aMote', new InstancedBufferAttribute(own, 4));
    geometry.instanceCount = MOTES;
    this.mesh = new Mesh(geometry, notToon('air', new ShaderMaterial({
      name: 'pollen', vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.uniforms, transparent: true, depthWrite: false,
      defines: { ACROSS: metres(ACROSS), TALL: metres(TALL), NEAR: metres(NEAR), PLANET: metres(GROUND_SPHERE_RADIUS), LIT_CELLS: metres(LIT_CELLS), LIT_CELL: metres(LIT_CELL) },
    })));
    this.mesh.name = 'pollen';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    this.mesh.onBeforeRender = (_renderer, _scene, camera) => {
      middleOfView(camera, this.uniforms.uMiddle.value);
    };
    this.group.add(this.mesh);
  }

  /** `amount` 0..1. */
  update(elapsed: number, amount: number): void {
    this.mesh.visible = amount > 0.01;
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uAmount.value = amount;
  }

  /** Where the park's lights are and what colour: the lamps, and every bulb drawn under `strings`. Once, when they all stand. */
  lightsFrom(lamps: readonly Readonly<Vector3>[], lampColour: number, strings: readonly Object3D[]): void {
    const sum = new Float32Array(LIT_CELLS * LIT_CELLS * 4);
    const colour = new Color(lampColour);
    for (const { x, y, z } of lamps) shine(sum, x, y, z, colour, 1);
    const place = new Matrix4();
    for (const root of strings) root.traverse((child) => {
      if (!(child instanceof InstancedMesh) || !child.instanceColor || child.name.includes('halo')) return;
      for (let i = 0; i < child.count; i += 1) {
        child.getMatrixAt(i, place);
        child.getColorAt(i, colour);
        const most = Math.max(colour.r, colour.g, colour.b);
        // By day a bulb is dark, but never quite black: its colour is still there.
        if (most > 1e-4) shine(sum, place.elements[12]!, place.elements[13]!, place.elements[14]!, colour.multiplyScalar(1 / most), 0.45);
      }
    });
    const data = this.lit.image.data!;
    for (let i = 0; i < sum.length; i += 4) {
      const much = sum[i + 3]!;
      if (much <= 0) continue;
      for (let k = 0; k < 3; k += 1) data[i + k] = Math.min(255, (sum[i + k]! / much) * 255);
      data[i + 3] = Math.min(1, much) * 255;
    }
    this.lit.needsUpdate = true;
  }

  dispose(): void {
    this.lit.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** Adds one light to the picture, seen from above. */
function shine(sum: Float32Array, x: number, y: number, z: number, colour: Readonly<Color>, strength: number): void {
  const down = GROUND_SPHERE_RADIUS / Math.hypot(x, y + GROUND_SPHERE_RADIUS, z);
  const cx = (x * down) / LIT_CELL + LIT_CELLS / 2 - 0.5;
  const cz = (z * down) / LIT_CELL + LIT_CELLS / 2 - 0.5;
  const reach = LIT_REACH / LIT_CELL;
  for (let iz = Math.max(0, Math.ceil(cz - reach)); iz <= Math.min(LIT_CELLS - 1, cz + reach); iz += 1) {
    for (let ix = Math.max(0, Math.ceil(cx - reach)); ix <= Math.min(LIT_CELLS - 1, cx + reach); ix += 1) {
      const near = Math.max(0, 1 - Math.hypot(ix - cx, iz - cz) / reach) * strength;
      const at = (ix + iz * LIT_CELLS) * 4;
      sum[at] = sum[at]! + colour.r * near;
      sum[at + 1] = sum[at + 1]! + colour.g * near;
      sum[at + 2] = sum[at + 2]! + colour.b * near;
      sum[at + 3] = sum[at + 3]! + near;
    }
  }
}
