import {
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import { GROUND_SPHERE_RADIUS } from '../core/constants';
import { Rng } from '../core/mathUtils';
import { CULLS_ITSELF } from './cullSquares';

/**
 * **It snows in the park at Christmas** (Jim, 25 Dec 2026: *"it should be
 * snowing ... either a shader or simple particles"*).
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
    // One not to be seen is not drawn at all.
    if (vAlpha <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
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

const defined = (metres: number): string => metres.toFixed(3);

export class Snowfall {
  readonly group = new Group();

  private readonly geometry = new InstancedBufferGeometry();
  private readonly material: ShaderMaterial;
  private readonly middle = new Vector3();
  private readonly uniforms = {
    uTime: { value: 0 },
    uMiddle: { value: this.middle },
    uAmount: { value: 1 },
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

    this.material = new ShaderMaterial({
      name: 'snowfall',
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: this.uniforms,
      defines: { ACROSS: defined(ACROSS), TALL: defined(TALL), NEAR: defined(NEAR), PLANET: defined(GROUND_SPHERE_RADIUS) },
      transparent: true,
      depthWrite: false,
    });
    const mesh = new Mesh(this.geometry, this.material);
    mesh.name = 'snowflakes';
    // Its flakes are wherever the camera is; there is no box to cull by.
    mesh.frustumCulled = false;
    // The view's own middle, from whichever camera is drawing: the follow
    // camera, a ride's, or `/view`'s.
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      camera.getWorldDirection(this.middle).multiplyScalar(Math.min(100, AHEAD * camera.projectionMatrix.elements[5]!));
      this.middle.x += camera.matrixWorld.elements[12]!;
      this.middle.y += camera.matrixWorld.elements[13]!;
      this.middle.z += camera.matrixWorld.elements[14]!;
    };
    // After the park's other see-through things: it is in front of nearly all of them.
    mesh.renderOrder = 5;
    this.group.add(mesh);
  }

  /** `night` and `space` are the sky's own, 0..1 (`DayNight`). */
  update(elapsed: number, night: number, space: number): void {
    const amount = 0.92 * (1 - Math.min(1, space * 2.5));
    this.group.visible = amount > 0.01;
    if (!this.group.visible) return;
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uAmount.value = amount;
    this.uniforms.uLight.value = 1 - 0.45 * night;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
