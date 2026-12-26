import {
  AdditiveBlending,
  DoubleSide,
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Sphere,
  Vector3,
  Float32BufferAttribute,
} from 'three';
import { Rng } from '../../core/mathUtils';
import type { Shell } from './programme';
import { notToon } from '../../art/style/notToon';

/**
 * **Every spark of the show, in one draw.** Each is an instance written once,
 * as the show is built: where it starts, how fast, when it lights and how long
 * it burns. The shader works out where it is from the show's clock, so a frame
 * of the finale costs the processor one number.
 *
 * A spark is drawn as a streak from where it is back to where it was a moment
 * ago, glowing. A shell is its rocket's climb, a soft glow as it opens (small
 * against the sky: nothing here lights up the whole screen), and its sparks.
 */

/** Seconds a rocket climbs before its shell bursts. */
export const CLIMB_SECONDS = 1.35;
/** Where the rockets go up from, under their burst: this far over the picnic area's level, metres. */
const LAUNCH_HEIGHT = -7;

interface Spark {
  readonly origin: Vector3;
  readonly velocity: Vector3;
  readonly birth: number;
  readonly life: number;
  readonly drag: number;
  readonly gravity: number;
  readonly colour: Color;
  readonly second: Color;
  readonly width: number;
  /** Seconds of its own past the streak trails back over. */
  readonly tail: number;
  readonly twinkle: number;
}

const VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uThinnest;
  attribute vec3 aOrigin;
  attribute vec3 aVelocity;
  attribute vec4 aLife; // birth, life, drag, gravity
  attribute vec3 aLook; // width, tail, twinkle
  attribute vec3 aColour;
  attribute vec3 aSecond;
  varying vec2 vAt;
  varying float vRound;
  varying vec3 vColour;

  vec3 whereAt(float t) {
    float k = aLife.z;
    float e = (1.0 - exp(-k * t)) / k;
    return aOrigin + aVelocity * e - vec3(0.0, aLife.w * (t - e) / k, 0.0);
  }

  void main() {
    float age = uTime - aLife.x;
    if (age < 0.0 || age > aLife.y) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vAt = vec2(0.0);
      vRound = 0.0;
      vColour = vec3(0.0);
      return;
    }
    vRound = step(aLook.y, 0.0);
    float burnt = age / aLife.y;
    vec4 head = modelViewMatrix * vec4(whereAt(age), 1.0);
    vec4 tail = modelViewMatrix * vec4(whereAt(max(0.0, age - aLook.y)), 1.0);
    float width = max(aLook.x * (1.0 - 0.45 * burnt), -head.z * uThinnest);
    vec3 along = head.xyz - tail.xyz;
    float reach = length(along);
    along = reach > 0.001 ? along / reach : vec3(0.0, 1.0, 0.0);
    vec3 across = cross(along, normalize(head.xyz));
    float turned = length(across);
    across = turned > 0.05 ? across / turned : vec3(1.0, 0.0, 0.0);
    vec3 upright = cross(normalize(head.xyz), across);
    vec3 at = mix(tail.xyz, head.xyz, position.y * 0.5 + 0.5) + upright * position.y * width + across * position.x * width;
    vAt = vec2(position.x, position.y);
    // White-hot as it lights, its own colour, then the shell's second one as it dies.
    vec3 colour = mix(mix(vec3(1.0, 0.96, 0.86), aColour, 0.6), aColour, smoothstep(0.0, 0.14, burnt));
    colour = mix(colour, aSecond, smoothstep(0.55, 0.9, burnt));
    // Dimmest where they are all still on top of one another.
    float bright = mix(0.05, 1.0, smoothstep(0.0, 0.3, burnt)) * (1.0 - smoothstep(0.45, 1.0, burnt));
    float glitter = 0.5 + 0.5 * sin(uTime * 26.0 + aLook.z * 40.0);
    bright *= mix(1.0, glitter, step(0.001, aLook.z) * smoothstep(0.35, 0.6, burnt));
    vColour = colour * bright;
    gl_Position = projectionMatrix * vec4(at, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec2 vAt;
  varying float vRound;
  varying vec3 vColour;
  void main() {
    float across = 1.0 - abs(vAt.x);
    float along = smoothstep(-1.0, 0.75, vAt.y) * (1.0 - smoothstep(0.7, 1.0, vAt.y));
    float ball = max(0.0, 1.0 - length(vAt));
    float glow = mix(across * across * along, ball * ball, vRound);
    gl_FragColor = vec4(vColour * (glow * 1.5 + pow(glow, 4.0) * 1.2), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** A point on a ball, evenly spread. */
function onBall(rng: Rng, into: Vector3): Vector3 {
  const up = rng.range(-1, 1);
  const round = rng.range(0, Math.PI * 2);
  const flat = Math.sqrt(1 - up * up);
  return into.set(Math.cos(round) * flat, up, Math.sin(round) * flat);
}

/** Outlines a set piece is drawn in, 1 across, facing the children. */
function heart(t: number): [number, number] {
  const a = t * Math.PI * 2;
  return [(16 * Math.pow(Math.sin(a), 3)) / 17, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2.5) / 17];
}
function star(t: number): [number, number] {
  const point = t * 10;
  const k = Math.floor(point);
  const f = point - k;
  const corner = (i: number): [number, number] => {
    const reach = i % 2 === 0 ? 1 : 0.42;
    const a = (i / 10) * Math.PI * 2;
    return [Math.sin(a) * reach, Math.cos(a) * reach];
  };
  const [ax, ay] = corner(k);
  const [bx, by] = corner(k + 1);
  return [ax + (bx - ax) * f, ay + (by - ay) * f];
}

function sparksOf(shell: Shell, rng: Rng, out: Spark[]): void {
  const burst = new Vector3(shell.x, shell.y, shell.z);
  const colour = new Color(shell.colour);
  const second = new Color(shell.second);
  const gold = new Color(0xffc878);
  const way = new Vector3();

  // The rocket: up fast and slowing, a streak with sparks falling off it.
  const from = new Vector3(shell.x * 0.75, LAUNCH_HEIGHT, shell.z);
  const drag = 1.1;
  const climb = new Vector3().subVectors(burst, from).multiplyScalar(drag / (1 - Math.exp(-drag * CLIMB_SECONDS)));
  const lit = shell.at - CLIMB_SECONDS;
  out.push({ origin: from, velocity: climb, birth: lit, life: CLIMB_SECONDS * 1.02, drag, gravity: 0, colour: gold, second: gold, width: 0.42, tail: 0.16, twinkle: 0 });
  for (let i = 0; i < 16; i += 1) {
    const t = (i / 16) * CLIMB_SECONDS * 0.95;
    const at = from.clone().addScaledVector(climb, (1 - Math.exp(-drag * t)) / drag);
    out.push({
      origin: at,
      velocity: onBall(rng, new Vector3()).multiplyScalar(0.8),
      birth: lit + t,
      life: rng.range(0.4, 0.8),
      drag: 1.5,
      gravity: 5,
      colour: gold,
      second: gold,
      width: 0.16,
      tail: 0.08,
      twinkle: rng.range(0.1, 1),
    });
  }

  // The glow it opens with: a third of its own size, fading as the sparks fly.
  out.push({ origin: burst, velocity: way.clone(), birth: shell.at - 0.02, life: 0.7, drag: 1, gravity: 0, colour: colour.clone().multiplyScalar(0.32), second: colour.clone().multiplyScalar(0.2), width: shell.size * 0.42, tail: 0, twinkle: 0 });

  const spark = (velocity: Vector3, given: Partial<Spark> = {}): void => {
    out.push({ origin: burst, velocity, birth: shell.at, life: rng.range(1.5, 2.1), drag: 1.7, gravity: 4.2, colour, second, width: 0.4, tail: 0.15, twinkle: 0, ...given });
  };
  const flying = (reach: number, k: number): number => reach * k;

  switch (shell.kind) {
    case 'peony':
      for (let i = 0; i < 150; i += 1) spark(onBall(rng, new Vector3()).multiplyScalar(flying(shell.size, 1.7) * rng.range(0.9, 1.04)));
      break;
    case 'double':
      for (let i = 0; i < 110; i += 1) spark(onBall(rng, new Vector3()).multiplyScalar(flying(shell.size, 1.7) * rng.range(0.95, 1.03)), { second: colour });
      for (let i = 0; i < 70; i += 1) spark(onBall(rng, new Vector3()).multiplyScalar(flying(shell.size, 1.7) * rng.range(0.42, 0.5)), { colour: second, second });
      break;
    case 'ring': {
      const tilt = rng.range(-0.9, 0.9);
      const lean = rng.range(-0.5, 0.5);
      for (let i = 0; i < 72; i += 1) {
        const a = (i / 72) * Math.PI * 2;
        const v = new Vector3(Math.cos(a), Math.sin(a) * Math.cos(tilt), Math.sin(a) * Math.sin(tilt));
        v.applyAxisAngle(new Vector3(0, 0, 1), lean).multiplyScalar(flying(shell.size, 1.7));
        spark(v, { width: 0.36 });
      }
      for (let i = 0; i < 40; i += 1) spark(onBall(rng, new Vector3()).multiplyScalar(flying(shell.size, 1.7) * 0.4), { colour: second });
      break;
    }
    case 'heart':
    case 'star': {
      const outline = shell.kind === 'heart' ? heart : star;
      const count = 120;
      for (let i = 0; i < count; i += 1) {
        const [x, y] = outline(i / count);
        // Barely falling, and every spark as long-lived as the next, so the shape hangs there to be seen.
        // Seen from the benches, right is the area's own left: the shapes are both the same either way.
        spark(new Vector3(x, y, rng.range(-0.04, 0.04)).multiplyScalar(flying(shell.size, 1.9)), { life: rng.range(2.9, 3.3), drag: 1.9, gravity: 1.4, second: colour, width: 0.42, tail: 0.1 });
      }
      break;
    }
    case 'willow':
      for (let i = 0; i < 120; i += 1) {
        spark(onBall(rng, new Vector3()).multiplyScalar(flying(shell.size, 1.25) * rng.range(0.55, 1)), {
          life: rng.range(2.9, 4.1),
          drag: 1.25,
          gravity: 6.2,
          colour: gold,
          second: gold,
          width: 0.26,
          tail: 0.55,
          twinkle: rng.range(0.1, 1),
        });
      }
      break;
    case 'palm':
      for (let i = 0; i < 26; i += 1) {
        const a = (i / 26) * Math.PI * 2;
        const v = new Vector3(Math.cos(a), rng.range(0.25, 0.75), Math.sin(a)).normalize().multiplyScalar(flying(shell.size, 1.5));
        for (let j = 0; j < 4; j += 1) spark(v.clone().multiplyScalar(1 - j * 0.05), { life: rng.range(2.1, 2.5), drag: 1.5, gravity: 6.5, width: 0.42 - j * 0.06, tail: 0.42 });
      }
      break;
    case 'crackle':
      for (let i = 0; i < 80; i += 1) spark(onBall(rng, new Vector3()).multiplyScalar(flying(shell.size, 1.7) * rng.range(0.6, 1)), { life: rng.range(1.1, 1.5) });
      for (let i = 0; i < 90; i += 1) {
        // Little pops where the first sparks have got to.
        const at = burst.clone().add(onBall(rng, way).multiplyScalar(shell.size * rng.range(0.5, 0.95)));
        at.y -= 1.2;
        out.push({ origin: at, velocity: new Vector3(0, -0.6, 0), birth: shell.at + rng.range(0.75, 1.9), life: rng.range(0.22, 0.4), drag: 1, gravity: 2, colour: second, second, width: 0.55, tail: 0.02, twinkle: 0 });
      }
      break;
  }
}

export interface Sparks {
  readonly mesh: Mesh;
  /** How many sparks the whole show has. */
  readonly count: number;
  /** The show's clock, seconds: every spark is where it is at that moment. */
  setTime(seconds: number): void;
  /** The finest a spark may be drawn, as a share of its distance: about two pixels and a half. */
  setLens(fovRadians: number, heightPixels: number): void;
  dispose(): void;
}

export function buildSparks(shells: readonly Shell[]): Sparks {
  const rng = new Rng(0x5baa);
  const sparks: Spark[] = [];
  for (const shell of shells) sparksOf(shell, rng, sparks);

  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const column = (size: number, write: (spark: Spark, into: Float32Array, at: number) => void): InstancedBufferAttribute => {
    const values = new Float32Array(sparks.length * size);
    sparks.forEach((spark, i) => write(spark, values, i * size));
    return new InstancedBufferAttribute(values, size);
  };
  geometry.setAttribute('aOrigin', column(3, (s, v, i) => s.origin.toArray(v, i)));
  geometry.setAttribute('aVelocity', column(3, (s, v, i) => s.velocity.toArray(v, i)));
  geometry.setAttribute('aLife', column(4, (s, v, i) => v.set([s.birth, s.life, s.drag, s.gravity], i)));
  geometry.setAttribute('aLook', column(3, (s, v, i) => v.set([s.width, s.tail, s.twinkle], i)));
  geometry.setAttribute('aColour', column(3, (s, v, i) => s.colour.toArray(v, i)));
  geometry.setAttribute('aSecond', column(3, (s, v, i) => s.second.toArray(v, i)));
  geometry.instanceCount = sparks.length;
  geometry.boundingSphere = new Sphere(new Vector3(), 500);

  const uniforms = { uTime: { value: -1 }, uThinnest: { value: 0.0016 } };
  const material = notToon('spark', new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  }));
  const mesh = new Mesh(geometry, material);
  mesh.name = 'fireworks:sparks';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return {
    mesh,
    count: sparks.length,
    setTime(seconds: number): void {
      uniforms.uTime.value = seconds;
    },
    setLens(fovRadians: number, heightPixels: number): void {
      uniforms.uThinnest.value = (2.4 * Math.tan(fovRadians / 2)) / Math.max(1, heightPixels);
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
