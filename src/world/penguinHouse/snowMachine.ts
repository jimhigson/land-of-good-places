import { Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector4, type Object3D } from 'three';
import { snowMachine } from '../../art/models/penguinHouseAssets';
import { notToon } from '../../art/style/notToon';
import { Rng } from '../../core/mathUtils';
import type { Physics } from '../../physics/Physics';
import { CULLS_ITSELF } from '../cullSquares';
import { SNOW_MACHINE } from './layout';
import { playPuff } from './sound';
import type { Tops } from './tops';

/**
 * **The snow machine** (Jim, 31 December 2026: a machine in the igloo *"that
 * fires snowy particles into the air that fall down and vanish as if
 * melting"*): it puffs, waits, and puffs again.
 *
 * One draw, worked out from the clock in its own shader as the park's snow is
 * (`world/Snowfall.ts`): nothing is moved on the CPU. The puffs come round every
 * {@link ROUND_OF} seconds and each flake flies the same way each time, so where
 * it comes down is known when the room is built. There it lies, shrinks,
 * glints wet, and is gone; on anybody it meets, it melts.
 */
const FLAKES = 420;
/** The puffs, seconds: when each begins and how long it blows. */
const ROUND_OF = 27;
const PUFFS = [[0.6, 3], [9.4, 2.4], [17.6, 3.4]] as const;
/** The air's hold on a flake, 1/seconds, and how fast it sinks in it, metres a second. */
const HOLD = 1.15;
const SINKS = 1.05;
const MELTS_IN = 1.5;
/** Penguins and her. */
export const WARM = 7;

const VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uMany;
  uniform vec4 uWarm[${WARM}];
  attribute vec4 aFlies; // how it leaves the machine, metres a second; and when
  attribute vec3 aLands; // when it comes down, seconds after; how big; its own number
  varying vec2 vUv;
  varying vec2 vShown; // how much of it, and how wet
  void main() {
    vUv = uv;
    float age = mod(uTime - aFlies.w, ${ROUND_OF.toFixed(1)});
    float down = age - aLands.x;
    if (aLands.x <= 0.0 || down > ${MELTS_IN.toFixed(1)} || aLands.z > uMany) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float t = min(age, aLands.x);
    vec3 sinks = vec3(aLands.z * 0.5 - 0.45, -${SINKS.toFixed(2)}, 0.3 - aLands.z * 0.5);
    vec3 at = position0 + (aFlies.xyz - sinks) * (1.0 - exp(-${HOLD.toFixed(2)} * t)) / ${HOLD.toFixed(2)} + sinks * t;
    // It sways as it sinks, and is where it should be as it lands.
    float sway = 0.16 * smoothstep(0.8, 2.0, t) * smoothstep(0.0, 1.0, aLands.x - t);
    at.xz += sway * vec2(sin(t * 2.1 + aLands.z * 40.0), cos(t * 1.7 + aLands.z * 70.0));
    float left = 1.0 - smoothstep(0.25, ${MELTS_IN.toFixed(1)}, down);
    for (int i = 0; i < ${WARM}; i++) left = min(left, smoothstep(1.0, 1.4, distance(at, uWarm[i].xyz) / uWarm[i].w));
    vec4 seen = modelViewMatrix * vec4(at, 1.0);
    left *= smoothstep(1.2, 2.6, -seen.z) * smoothstep(0.0, 0.12, age);
    float size = aLands.y * (0.35 + 0.65 * left);
    vShown = vec2(left, smoothstep(0.1, 0.6, down) * (1.0 - smoothstep(0.7, 1.3, down)));
    // Its middle a little over what it lies on.
    seen.xyz += (viewMatrix * vec4(0.0, size * 0.35, 0.0, 0.0)).xyz;
    seen.xy += position.xy * size;
    gl_Position = projectionMatrix * seen;
    if (left <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;
const FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vShown;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float a = 1.0 - smoothstep(0.5, 1.0, r);
    // White snow on white snow: a blue edge to it.
    vec3 flake = mix(vec3(1.0), vec3(0.55, 0.76, 0.93), smoothstep(0.35, 0.95, r));
    float glint = vShown.y * (1.0 - smoothstep(0.0, 0.35, length(vUv - vec2(0.4, 0.62)) * 2.0));
    gl_FragColor = vec4(mix(flake, vec3(0.62, 0.84, 0.97), vShown.y * 0.7) + glint, a * vShown.x);
    if (gl_FragColor.a < 0.02) discard;
    #include <colorspace_fragment>
  }
`;

export class SnowMachine {
  /** In the picture's frame. */
  readonly root = new Group();
  /** It is blowing now. */
  blowing = false;
  /** Fewer flakes, for a picture she has to aim through. */
  thin = false;

  private readonly fan: Object3D;
  private readonly flakes: Mesh;
  private readonly uniforms = { uTime: { value: 0 }, uMany: { value: 1 }, uWarm: { value: Array.from({ length: WARM }, () => new Vector4(0, -50, 0, 1)) } };
  private readonly material: ShaderMaterial;
  private time = 0;
  private spin = 0;

  constructor(tops: Tops) {
    this.root.name = 'penguin-house-snow';
    const { root, fan, solids } = snowMachine();
    this.fan = fan;
    this.solids = solids;
    root.position.set(SNOW_MACHINE.x, 0, SNOW_MACHINE.z);
    root.rotation.y = SNOW_MACHINE.turn;
    this.root.add(root);

    const { turn, up, axle, muzzle } = SNOW_MACHINE;
    // flat-ok: the hall is its own flat space
    const mouth = { x: SNOW_MACHINE.x + Math.sin(turn) * Math.cos(up) * muzzle, y: axle + Math.sin(up) * muzzle, z: SNOW_MACHINE.z + Math.cos(turn) * Math.cos(up) * muzzle };
    const quad = new PlaneGeometry(1, 1);
    const shape = new InstancedBufferGeometry();
    shape.setIndex(quad.getIndex());
    shape.setAttribute('position', quad.getAttribute('position'));
    shape.setAttribute('uv', quad.getAttribute('uv'));
    shape.instanceCount = FLAKES;
    const flies = new Float32Array(FLAKES * 4);
    const lands = new Float32Array(FLAKES * 3);
    const rng = new Rng(0x5f10c);
    const longest = PUFFS.reduce((sum, [, blows]) => sum + blows, 0);
    for (let i = 0; i < FLAKES; i += 1) {
      let into = (i / FLAKES) * longest;
      const puff = PUFFS.find(([, blows]) => (into < blows ? true : ((into -= blows), false))) ?? PUFFS[0];
      const [round, rise, fast] = [turn + (rng.unit() - 0.5) * 0.95, up + (rng.unit() - 0.5) * 0.4, 6.4 + rng.unit() * 5.6];
      const own = rng.unit();
      const v = [Math.sin(round) * Math.cos(rise) * fast, Math.sin(rise) * fast, Math.cos(round) * Math.cos(rise) * fast] as const; // flat-ok: as above
      flies.set([...v, puff[0] + into], i * 4);
      const sinks = [own * 0.5 - 0.45, -SINKS, 0.3 - own * 0.5] as const;
      const place = (axis: 0 | 1 | 2, t: number): number => [mouth.x, mouth.y, mouth.z][axis]! + ((v[axis] - sinks[axis]) * (1 - Math.exp(-HOLD * t))) / HOLD + sinks[axis] * t;
      let t = 0.5;
      while (t < 14 && place(1, t) > tops(place(0, t), place(2, t))) t += 0.03;
      lands.set([t, 0.085 + rng.unit() * 0.08, own], i * 3);
    }
    shape.setAttribute('aFlies', new InstancedBufferAttribute(flies, 4));
    shape.setAttribute('aLands', new InstancedBufferAttribute(lands, 3));
    this.material = notToon('spark', new ShaderMaterial({
      name: 'penguin-house-snow',
      vertexShader: VERTEX.replace('position0', `vec3(${mouth.x.toFixed(3)}, ${mouth.y.toFixed(3)}, ${mouth.z.toFixed(3)})`),
      fragmentShader: FRAGMENT,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
    }));
    this.flakes = new Mesh(shape, this.material);
    this.flakes.name = 'penguin-house-snowflakes';
    this.flakes.frustumCulled = false;
    this.flakes.renderOrder = 5;
    this.flakes.userData[CULLS_ITSELF] = 'snow: its shader places it';
    this.root.add(this.flakes);
  }

  private readonly solids: readonly Mesh[];

  makeSolid(physics: Physics): void {
    physics.solid(this.solids, 'mesh', 'penguin house snow machine');
  }

  /** Somebody warm: their middle, in the picture's frame, and how far round it a flake melts. */
  warm(which: number, x: number, y: number, z: number, round: number): void {
    this.uniforms.uWarm.value[which]?.set(x, y, z, round);
  }

  /** `near`: how near she is, 0 to 1, for what she hears. */
  update(dt: number, near: number): void {
    this.time = (this.time + dt) % ROUND_OF;
    this.uniforms.uTime.value = this.time;
    this.uniforms.uMany.value = this.thin ? 0.45 : 1;
    const was = this.blowing;
    this.blowing = PUFFS.some(([from, blows]) => this.time >= from && this.time < from + blows);
    if (this.blowing && !was && near > 0) playPuff(near);
    this.spin += ((this.blowing ? 16 : 1.2) - this.spin) * Math.min(1, dt * 3);
    this.fan.rotation.y += this.spin * dt;
  }

  dispose(): void {
    this.flakes.geometry.dispose();
    this.material.dispose();
  }
}
