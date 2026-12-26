import {
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  type DataTexture,
} from 'three';
import { notToon } from '../../art/style/notToon';
import { Rng } from '../../core/mathUtils';
import { CULLS_ITSELF } from '../cullSquares';
import { GROUND_SPHERE_RADIUS } from '../parkSize';
import { middleOfView } from '../Snowfall';
import { ROOF_CELL, ROOF_CELLS } from './roofMap';

/**
 * **The rain**, made as the snow is (`Snowfall.ts`): two draw calls placed by
 * their own shaders from the clock, falling towards the planet's centre round
 * the middle of the view, a pattern the camera moves past. Different from the
 * snow in three ways: a drop is a thin bright streak, it **stops at the highest
 * solid thing under it** ({@link RoofMap}), and there it makes a **splash**, a
 * little ring opening on the ground.
 *
 * It writes no depth, so nothing that draws lines from the depth picture ever
 * draws one round a drop.
 */

const DROPS = 4200;
const SPLASHES = 1100;
/** How far across, metres: the roof map's own width, so every drop has a roof to ask about. */
const ACROSS = ROOF_CELLS * ROOF_CELL;
const TALL = 26;
/** Nearer the eye than this there are none, as the snow's. */
const NEAR = 5;

const COMMON = /* glsl */ `
  uniform float uTime;
  uniform vec3 uMiddle;
  uniform highp sampler2D uRoof;

  /** The top of the highest solid thing over a column, metres over the planet. */
  float roofOver(vec2 column) {
    vec2 slot = mod(floor(column / CELL), CELLS);
    return texelFetch(uRoof, ivec2(slot), 0).r;
  }
  vec3 outAlong(vec2 column) {
    return vec3(column.x, sqrt(max(1.0, PLANET * PLANET - dot(column, column))), column.y) / PLANET;
  }
`;

const DROP_VERTEX = /* glsl */ `
  ${COMMON}
  uniform float uAmount;
  attribute vec4 aDrop;
  varying float vAlong;
  varying float vAcross;
  varying float vAlpha;

  void main() {
    float own = aDrop.w;
    vAlong = position.y + 0.5;
    vAcross = position.x * 2.0;

    vec3 fromCentre = uMiddle + vec3(0.0, PLANET, 0.0);
    float middleUp = length(fromCentre) - PLANET;
    vec2 middle = uMiddle.xz * PLANET / (PLANET + middleUp);
    vec2 column = middle + mod(aDrop.xy * ACROSS - middle + 0.5 * ACROSS, ACROSS) - 0.5 * ACROSS;

    float fall = aDrop.z * TALL - uTime * (9.0 + own * 4.0);
    float up = middleUp + mod(fall - middleUp + 0.5 * TALL, TALL) - 0.5 * TALL;
    float long_ = 0.5 + 0.35 * own;
    vec3 out_ = outAlong(column);
    // Leaning a little on the wind.
    vec3 along = normalize(out_ + vec3(0.09, 0.0, 0.05));
    vec3 foot = out_ * (PLANET + up) - vec3(0.0, PLANET, 0.0);

    vec4 low = viewMatrix * vec4(foot, 1.0);
    vec4 high = viewMatrix * vec4(foot + along * long_, 1.0);
    vec2 way = high.xy - low.xy;
    float shown = length(way);
    vec2 side = shown > 1e-4 ? vec2(way.y, -way.x) / shown : vec2(1.0, 0.0);
    vec4 seen = mix(low, high, vAlong);
    float away = -seen.z;
    // Never thinner than a pixel or so, however far the lens stands back.
    seen.xy += side * position.x * max(0.028, away * 0.0011 / projectionMatrix[1][1]);

    vec3 edge = abs(vec3(column - middle, up - middleUp)) / vec3(0.5 * ACROSS, 0.5 * ACROSS, 0.5 * TALL);
    float rim = max(edge.x, max(edge.y, edge.z));
    vAlpha = (1.0 - smoothstep(0.75, 1.0, rim)) * smoothstep(NEAR, NEAR + 2.5, away);
    // As it comes on, more drops rather than darker ones.
    if (own > uAmount || up < roofOver(column)) vAlpha = 0.0;
    gl_Position = projectionMatrix * seen;
    if (vAlpha <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

const DROP_FRAGMENT = /* glsl */ `
  uniform float uLight;
  varying float vAlong;
  varying float vAcross;
  varying float vAlpha;

  void main() {
    // Bright at the foot and fading up its tail.
    float a = (1.0 - vAlong) * (1.0 - vAcross * vAcross) * vAlpha * 0.62;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vec3(0.86, 0.94, 1.0) * uLight, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SPLASH_VERTEX = /* glsl */ `
  ${COMMON}
  uniform float uAmount;
  attribute vec4 aDrop;
  varying vec2 vAt;
  varying float vAge;
  varying float vAlpha;

  float some(float a, float b) { return fract(sin(a * 91.7 + b * 47.3) * 43758.5453); }

  void main() {
    vAt = position.xy * 2.0;
    float turn = uTime * (1.5 + 0.6 * aDrop.w) + aDrop.z * 7.0;
    float time_ = floor(turn);
    vAge = fract(turn);

    vec3 fromCentre = uMiddle + vec3(0.0, PLANET, 0.0);
    vec2 middle = uMiddle.xz * PLANET / length(fromCentre);
    vec2 middleCell = floor(middle / CELL);
    // A cell of the roof map, another one each time, at the very spot it was looked at.
    vec2 cell = floor(vec2(some(aDrop.x, mod(time_, 97.0)), some(aDrop.y, mod(time_, 89.0))) * CELLS);
    cell += CELLS * floor((middleCell - cell) / CELLS + 0.5);
    vec2 column = (cell + 0.15 + 0.7 * fract(cell * 0.618 + cell.yx * 0.3247)) * CELL;
    float top = roofOver(column);

    vec3 out_ = outAlong(column);
    vec3 east = normalize(vec3(out_.y, -out_.x, 0.0));
    vec3 north = cross(out_, east);
    float size = 0.13 + 0.1 * aDrop.w;
    vec3 world = out_ * (PLANET + top + 0.05) - vec3(0.0, PLANET, 0.0);
    world += (east * position.x + north * position.y) * 2.0 * size;
    vec4 seen = viewMatrix * vec4(world, 1.0);

    vec2 edge = abs(column - middle) / (0.5 * ACROSS);
    vAlpha = (1.0 - smoothstep(0.75, 1.0, max(edge.x, edge.y))) * smoothstep(NEAR * 0.5, NEAR, -seen.z);
    gl_Position = projectionMatrix * seen;
    if (aDrop.w > uAmount || vAlpha <= 0.0 || abs(top) > 1000.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

const SPLASH_FRAGMENT = /* glsl */ `
  uniform float uLight;
  varying vec2 vAt;
  varying float vAge;
  varying float vAlpha;

  void main() {
    float r = length(vAt);
    float ring = 1.0 - smoothstep(0.0, 0.2, abs(r - 0.8 * sqrt(vAge)));
    float a = ring * (1.0 - vAge) * vAlpha * 0.75;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vec3(0.93, 0.97, 1.0) * uLight, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const metres = (value: number): string => value.toFixed(3);

export class Rain {
  readonly group = new Group();
  /** The middle of the view as last drawn, for the roof map to look round. */
  readonly middle = new Vector3();

  private readonly uniforms;
  private readonly drops: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly splashes: Mesh<InstancedBufferGeometry, ShaderMaterial>;

  constructor(roof: DataTexture) {
    this.group.name = 'rain';
    this.group.userData[CULLS_ITSELF] = 'rain: placed round the camera by its own shader';
    this.uniforms = {
      uTime: { value: 0 },
      uMiddle: { value: this.middle },
      uRoof: { value: roof },
      uAmount: { value: 0 },
      uLight: { value: 1 },
    };
    this.drops = this.build('raindrops', DROPS, 0x4a11, DROP_VERTEX, DROP_FRAGMENT, 5);
    this.splashes = this.build('rain-splashes', SPLASHES, 0x5b1a5, SPLASH_VERTEX, SPLASH_FRAGMENT, 4);
    this.drops.onBeforeRender = (_renderer, _scene, camera) => {
      middleOfView(camera, this.middle);
    };
    this.splashes.onBeforeRender = this.drops.onBeforeRender;
    this.drops.visible = this.splashes.visible = false;
  }

  /** `amount` 0..1; `night` is the sky's own (`DayNight`). */
  update(elapsed: number, amount: number, night: number): void {
    // Never the group's: a park group that is hidden is taken out of the scene
    // (`DrawnSpaces`), and the boot's shader warm-up would then miss the rain.
    this.drops.visible = this.splashes.visible = amount > 0.005;
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uAmount.value = amount;
    this.uniforms.uLight.value = 1 - 0.45 * night;
  }

  dispose(): void {
    for (const mesh of [this.drops, this.splashes]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }

  private build(name: string, count: number, seed: number, vertexShader: string, fragmentShader: string, order: number) {
    const quad = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(quad.getIndex());
    geometry.setAttribute('position', quad.getAttribute('position'));
    const rng = new Rng(seed);
    const own = new Float32Array(count * 4);
    for (let i = 0; i < own.length; i += 1) own[i] = rng.unit();
    geometry.setAttribute('aDrop', new InstancedBufferAttribute(own, 4));
    geometry.instanceCount = count;
    const material = notToon('air', new ShaderMaterial({
      name,
      vertexShader,
      fragmentShader,
      uniforms: this.uniforms,
      defines: {
        ACROSS: metres(ACROSS),
        TALL: metres(TALL),
        NEAR: metres(NEAR),
        CELL: metres(ROOF_CELL),
        CELLS: metres(ROOF_CELLS),
        PLANET: metres(GROUND_SPHERE_RADIUS),
      },
      transparent: true,
      depthWrite: false,
    }));
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    this.group.add(mesh);
    return mesh;
  }
}
