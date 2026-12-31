import { Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector4, type InstancedMesh } from 'three';
import { snowMachines } from '../../art/models/penguinHouseAssets';
import { notToon } from '../../art/style/notToon';
import { angleDelta, Rng } from '../../core/mathUtils';
import type { Physics } from '../../physics/Physics';
import { CULLS_ITSELF } from '../cullSquares';
import { IGLOO_TOP, PENGUIN_ROOM_RADIUS, SNOW_MACHINE, SNOW_MACHINES } from './layout';
import { playPuff } from './sound';
import type { Tops } from './tops';

/**
 * **The snow machines** (Jim, 31 December 2026: a machine in the igloo *"that
 * fires snowy particles into the air that fall down and vanish as if
 * melting"*, and then *"snow in most of the room"*): each puffs, waits, and
 * puffs again, turn and turn about, and between them it snows on all of the hall.
 *
 * One draw, worked out from the clock in its own shader as the park's snow is
 * (`world/Snowfall.ts`): nothing is moved on the CPU. The puffs come round every
 * {@link ROUND_OF} seconds and each flake flies the same way each time, so where
 * it comes down is known when the room is built. There it lies, shrinks,
 * glints wet, and is gone; on anybody it meets, it melts.
 */
const FLAKES = 1500;
/** The puffs, seconds: when each begins and how long it blows; and the other machine's come this long after. */
const ROUND_OF = 27;
const PUFFS = [[0.6, 3], [9.4, 2.4], [17.6, 3.4]] as const;
const LATER = 4.6;
/** The air's hold on a flake, 1/seconds, and how fast it sinks in it, metres a second. */
const HOLD = 0.8;
const SINKS = 1.05;
const MELTS_IN = 1.5;
/** How fast one is blown up, and the most it is blown along, metres a second; and how far to the side of the drum, radians. */
const UP = [4.5, 10.5] as const;
const MOST_ALONG = 17;
const ASIDE = 1.3;
/** While she feeds the penguins, so much of it. */
const THIN = 0.18;
/** Penguins and her. */
export const WARM = 7;

const VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uMany;
  uniform vec4 uWarm[${WARM}];
  attribute vec4 aFlies; // how it leaves the machine, metres a second; and when
  attribute vec4 aLands; // when it comes down, seconds after; how big; its own number; which machine's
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

/** One flake: how it leaves which machine, when in the round, and when and where it comes down. */
export interface Flake {
  readonly from: number;
  readonly v: readonly [number, number, number];
  readonly at: number;
  readonly falls: number;
  readonly own: number;
  readonly x: number;
  readonly z: number;
}

// flat-ok: the hall is its own flat space
const MOUTHS = SNOW_MACHINES.map(({ x, z, turn }) => {
  const { up, axle, muzzle } = SNOW_MACHINE;
  return [x + Math.sin(turn) * Math.cos(up) * muzzle, axle + Math.sin(up) * muzzle, z + Math.cos(turn) * Math.cos(up) * muzzle] as const;
});

/**
 * Where every flake goes. Each has its own patch of the hall to come down on,
 * spread evenly over all of it, and is blown there by the machine that points
 * most nearly at it: up under the ice, and then sinking. One whose way is barred,
 * by the hill of ice say, comes down on that.
 */
export function flakesOver(tops: Tops, many = FLAKES): Flake[] {
  const rng = new Rng(0x5f10c);
  const blows = PUFFS.reduce((sum, [, long]) => sum + long, 0);
  const flakes: Flake[] = [];
  for (let i = 0; i < many; i += 1) {
    // Evenly over a round floor: a sunflower's seeds.
    const [far, round] = [(PENGUIN_ROOM_RADIUS - 0.7) * Math.sqrt((i + 0.5) / many), i * 2.39996];
    const goal = [Math.sin(round) * far, 0, Math.cos(round) * far] as const; // flat-ok: as above
    const aside = SNOW_MACHINES.map(({ turn }, k) => {
      const [dx, dz] = [goal[0] - MOUTHS[k]![0], goal[2] - MOUTHS[k]![2]];
      return Math.hypot(dx, dz) + 9 * Math.abs(angleDelta(turn, Math.atan2(dx, dz)));
    });
    const from = aside[0]! < aside[1]! ? 0 : 1;
    const mouth = MOUTHS[from]!;
    const own = rng.unit();
    const sinks = [own * 0.5 - 0.45, -SINKS, 0.3 - own * 0.5] as const;
    const gone = (t: number): number => (1 - Math.exp(-HOLD * t)) / HOLD;
    let into = rng.unit() * blows;
    const puff = PUFFS.find(([, long]) => (into < long ? true : ((into -= long), false))) ?? PUFFS[0];
    for (let go = 0; go < 12; go += 1) {
      const rise = rng.range(...UP);
      const height = (t: number): number => mouth[1] + (rise + SINKS) * gone(t) - SINKS * t;
      let t = 0.5;
      while (t < 16 && height(t) > tops(goal[0], goal[2])) t += 0.03;
      const along = (axis: 0 | 2): number => (goal[axis] - mouth[axis] - sinks[axis] * t) / gone(t) + sinks[axis];
      const v = [along(0), rise, along(2)] as const;
      const place = (axis: 0 | 1 | 2, when: number): number => mouth[axis] + (v[axis] - sinks[axis]) * gone(when) + sinks[axis] * when;
      if (Math.hypot(v[0], v[2]) > MOST_ALONG || Math.abs(angleDelta(SNOW_MACHINES[from]!.turn, Math.atan2(v[0], v[2]))) > ASIDE) continue;
      let falls = 0.4;
      let roof = false;
      while (falls < 16 && place(1, falls) > tops(place(0, falls), place(2, falls))) {
        roof ||= Math.hypot(place(0, falls) / PENGUIN_ROOM_RADIUS, place(1, falls) / IGLOO_TOP, place(2, falls) / PENGUIN_ROOM_RADIUS) > 0.98; // flat-ok: as above
        falls += 0.03;
      }
      if (roof) continue;
      flakes.push({ from, v, at: (puff[0] + into + from * LATER) % ROUND_OF, falls, own, x: place(0, falls), z: place(2, falls) });
      break;
    }
  }
  return flakes;
}

export class SnowMachine {
  /** In the picture's frame. */
  readonly root = new Group();
  /** The first of them is blowing now. */
  get blowing(): boolean {
    return this.blows[0]!;
  }
  private readonly blows = SNOW_MACHINES.map(() => false);
  /** Fewer flakes, for a picture she has to aim through. */
  thin = false;

  private readonly turnFans: (by: readonly number[]) => void;
  private readonly flakes: Mesh;
  private readonly uniforms = { uTime: { value: 0 }, uMany: { value: 1 }, uWarm: { value: Array.from({ length: WARM }, () => new Vector4(0, -50, 0, 1)) } };
  private readonly material: ShaderMaterial;
  private time = 0;
  private readonly spin = SNOW_MACHINES.map(() => 0);
  private readonly turned = SNOW_MACHINES.map(() => 0);

  constructor(tops: Tops) {
    this.root.name = 'penguin-house-snow';
    const { root, solids, turnFans } = snowMachines(SNOW_MACHINES);
    this.turnFans = turnFans;
    this.solids = solids;
    this.root.add(root);

    const quad = new PlaneGeometry(1, 1);
    const shape = new InstancedBufferGeometry();
    shape.setIndex(quad.getIndex());
    shape.setAttribute('position', quad.getAttribute('position'));
    shape.setAttribute('uv', quad.getAttribute('uv'));
    const all = flakesOver(tops);
    shape.instanceCount = all.length;
    const flies = new Float32Array(all.flatMap(({ v, at }) => [...v, at]));
    const rng = new Rng(0x51e5);
    const lands = new Float32Array(all.flatMap(({ falls, own, from }) => [falls, 0.085 + rng.unit() * 0.08, own, from]));
    shape.setAttribute('aFlies', new InstancedBufferAttribute(flies, 4));
    shape.setAttribute('aLands', new InstancedBufferAttribute(lands, 4));
    this.material = notToon('spark', new ShaderMaterial({
      name: 'penguin-house-snow',
      vertexShader: VERTEX.replace('position0', `mix(${MOUTHS.map((mouth) => `vec3(${mouth.map((n) => n.toFixed(3)).join(', ')})`).join(', ')}, aLands.w)`),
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

  private readonly solids: readonly InstancedMesh[];

  makeSolid(physics: Physics): void {
    for (const part of this.solids) physics.solidInstances(part, 'mesh', 'penguin house snow machine');
  }

  /** Somebody warm: their middle, in the picture's frame, and how far round it a flake melts. */
  warm(which: number, x: number, y: number, z: number, round: number): void {
    this.uniforms.uWarm.value[which]?.set(x, y, z, round);
  }

  /** `her`: where she is, in the picture's frame, for what she hears. */
  update(dt: number, her: { readonly x: number; readonly z: number }): void {
    this.time = (this.time + dt) % ROUND_OF;
    this.uniforms.uTime.value = this.time;
    this.uniforms.uMany.value = this.thin ? THIN : 1;
    SNOW_MACHINES.forEach(({ x, z }, i) => {
      const was = this.blows[i]!;
      const at = (this.time - i * LATER + ROUND_OF) % ROUND_OF;
      const blows = PUFFS.some(([from, long]) => at >= from && at < from + long);
      this.blows[i] = blows;
      const near = Math.max(0, 1 - Math.hypot(her.x - x, her.z - z) / 12);
      if (blows && !was && near > 0) playPuff(near);
      this.spin[i]! += ((blows ? 16 : 1.2) - this.spin[i]!) * Math.min(1, dt * 3);
      this.turned[i] = (this.turned[i]! + this.spin[i]! * dt) % (Math.PI * 2);
    });
    this.turnFans(this.turned);
  }

  dispose(): void {
    this.flakes.geometry.dispose();
    this.material.dispose();
  }
}
