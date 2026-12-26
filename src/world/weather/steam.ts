import { Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, type Vector3 } from 'three';
import { notToon } from '../../art/style/notToon';
import { Rng } from '../../core/mathUtils';
import type { Physics } from '../../physics/Physics';
import { CULLS_ITSELF } from '../cullSquares';
import { GROUND_SPHERE_RADIUS } from '../parkSize';
import { pointIsOnDrawnPath } from '../paving';
import { terrainHeight } from '../terrain';
import { isOutdoors } from '../up';

/**
 * **Steam off the wet grass** when the sun comes out after rain (Jim, 26 Dec
 * 2026): soft round puffs that come up out of the lawn, curl, spread and are gone.
 *
 * One instanced draw of {@link WISPS} quads, stood up along the way out from
 * the planet and turned to the eye by their shader. A wisp that has finished is
 * given a new place round the middle of the view; one that would land on
 * paving, on water, on a roof or on anything else built is left out until its
 * next turn. It writes no depth, so it never has an ink line round it.
 */
const WISPS = 130;
/** Round puffs in each. */
const PUFFS = 6;
/** How far round the middle of the view, metres. */
const ROUND = 19;
/** Seconds one lasts, at least and at most. */
const LASTS = [6, 10] as const;
/** Something solid this far over the lawn is not the lawn. */
const ON_GRASS = 0.35;
/** Seconds before one with nowhere to rise from looks again. */
const LOOKS_AGAIN = 0.7;
/** Where a wisp's foot is looked at, metres from its middle. */
const FOOT = [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]] as const;

const VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uAmount;
  attribute vec4 aFoot;
  attribute vec3 aOwn;
  varying vec2 vAt;
  varying float vAlpha;
  varying float vOwn;

  void main() {
    float age = (uTime - aFoot.w) / aOwn.x;
    vOwn = aOwn.y;
    vAt = vec2(position.x * 2.0, position.y + 0.5);
    vAlpha = aOwn.z * smoothstep(0.0, 0.3, age) * smoothstep(1.0, 0.4, age);
    // As the ground dries, fewer of them rather than fainter ones.
    if (age < 0.0 || age > 1.0 || aOwn.y > uAmount || aOwn.z < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec3 out_ = normalize(aFoot.xyz + vec3(0.0, PLANET, 0.0));
    float tall = 3.0 + 1.6 * aOwn.y;
    float wide = 3.0 + 1.4 * age;
    vec3 foot = aFoot.xyz + out_ * (age * 0.9 - 0.45);
    vec3 side = normalize(cross(out_, cameraPosition - foot));
    vec3 p = foot + out_ * vAt.y * tall + side * position.x * wide;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColour;
  uniform float uTime;
  uniform float uStrength;
  varying vec2 vAt;
  varying float vAlpha;
  varying float vOwn;

  void main() {
    // Round puffs, one over another, that climb a line which curls either way,
    // and swell and thin out as they go up.
    float hand = vOwn * 97.0;
    float bend = fract(hand) < 0.5 ? -1.0 : 1.0;
    float clear_ = 1.0;
    for (int i = 0; i < PUFFS; i += 1) {
      float k = float(i);
      float up = fract(k / float(PUFFS) + uTime * 0.075 + vOwn * 7.0);
      float big = 0.13 + 0.20 * up + 0.05 * sin(hand + k * 2.4);
      vec2 at = vec2(bend * (0.34 * sin(up * 4.4 + uTime * 0.22 + hand) * up) + 0.10 * sin(k * 4.1 + hand), 0.14 + 0.66 * up);
      vec2 d = (vAt - at) / vec2(big * 1.35, big);
      clear_ *= 1.0 - 0.62 * exp(-dot(d, d) * 2.2) * smoothstep(0.0, 0.2, up) * smoothstep(1.0, 0.35, up);
    }
    float edge = smoothstep(1.0, 0.6, abs(vAt.x)) * smoothstep(0.0, 0.2, vAt.y) * smoothstep(1.0, 0.75, vAt.y);
    float alpha = (1.0 - clear_) * edge * vAlpha * uStrength;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uColour, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class Steam {
  readonly group = new Group();
  private readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly foot = new Float32Array(WISPS * 4).fill(-1e3);
  private readonly own = new Float32Array(WISPS * 3);
  private readonly feet: InstancedBufferAttribute;
  private readonly owns: InstancedBufferAttribute;
  private readonly rng = new Rng(0x57ea);
  private readonly physics: Physics;
  private readonly uniforms = { uTime: { value: 0 }, uAmount: { value: 0 }, uStrength: { value: 0.5 }, uColour: { value: new Color() } };

  constructor(physics: Physics) {
    this.physics = physics;
    this.group.name = 'steam';
    this.group.userData[CULLS_ITSELF] = 'steam: placed round the view as it rises';
    const quad = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(quad.getIndex());
    geometry.setAttribute('position', quad.getAttribute('position'));
    geometry.setAttribute('aFoot', (this.feet = new InstancedBufferAttribute(this.foot, 4).setUsage(DynamicDrawUsage)));
    geometry.setAttribute('aOwn', (this.owns = new InstancedBufferAttribute(this.own, 3).setUsage(DynamicDrawUsage)));
    geometry.instanceCount = WISPS;
    this.mesh = new Mesh(geometry, notToon('air', new ShaderMaterial({
      name: 'steam', vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.uniforms,
      defines: { PLANET: GROUND_SPHERE_RADIUS.toFixed(3), PUFFS }, transparent: true, depthWrite: false,
    })));
    this.mesh.name = 'steam';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    this.group.add(this.mesh);
  }

  /** `amount` 0..1; `middle` is the middle of the view; `light` the sun's colour. */
  update(elapsed: number, amount: number, middle: Vector3, light: Color): void {
    this.mesh.visible = amount > 0.01;
    if (!this.mesh.visible) return;
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uAmount.value = amount;
    this.uniforms.uColour.value.setRGB(1, 1, 1).lerp(light, 0.35);
    const { foot, own, rng } = this;
    let moved = false;
    let looks = 0;
    for (let i = 0; i < WISPS && looks < 6; i += 1) {
      const born = foot[i * 4 + 3]!;
      const never = born < 0;
      if (!never && elapsed - born < own[i * 3]! && elapsed >= born) continue;
      looks += 1;
      moved = true;
      const turn = rng.unit() * Math.PI * 2;
      const out = Math.sqrt(rng.unit()) * ROUND;
      const x = middle.x + Math.cos(turn) * out;
      const z = middle.z + Math.sin(turn) * out;
      foot[i * 4] = x;
      foot[i * 4 + 1] = terrainHeight(x, z);
      foot[i * 4 + 2] = z;
      // The first ones start part way through, so they do not all come up together.
      own[i * 3] = rng.range(LASTS[0], LASTS[1]);
      foot[i * 4 + 3] = Math.max(0, elapsed - (never ? rng.unit() * own[i * 3]! * 0.6 : 0));
      own[i * 3 + 1] = rng.unit();
      const grass = this.isGrass(x, foot[i * 4 + 1]!, z);
      own[i * 3 + 2] = grass ? 1 : 0;
      if (!grass) own[i * 3] = LOOKS_AGAIN;
    }
    if (!moved) return;
    this.feet.needsUpdate = true;
    this.owns.needsUpdate = true;
  }

  private isGrass(x: number, y: number, z: number): boolean {
    if (!isOutdoors(x, z)) return false;
    // Lawn under its middle and all round it, so none of it stands on paving.
    for (const [dx, dz] of FOOT) {
      if (pointIsOnDrawnPath(x + dx, z + dz, 'kerb') !== false || pointIsOnDrawnPath(x + dx, z + dz, 'surface') !== false) return false;
    }
    const from = 60;
    const long = Math.hypot(x, y + GROUND_SPHERE_RADIUS, z);
    const [ux, uy, uz] = [x / long, (y + GROUND_SPHERE_RADIUS) / long, z / long];
    const down = this.physics.stillBelow(x + ux * from, y + uy * from, z + uz * from, -ux, -uy, -uz, from + 10);
    return down === null || from - down < ON_GRASS;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
