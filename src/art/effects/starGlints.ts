import {
  Color,
  CustomBlending,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Sphere,
  Vector3,
  type IUniform,
} from 'three';
import { TAU, type Rng } from '../../core/mathUtils';
import { notToon } from '../style/notToon';

/**
 * **Star-shaped glints on something that sparkles**: a few come and go all the
 * while, and {@link StarGlints.burst} sets the whole of it off from one place
 * outwards. White-hot in the middle, with long thin rays; a few big flares with
 * a halo, a ring and small coloured ghosts as a lens gives; and glitter flying off.
 *
 * All of it is one draw, written once; the shader works out from a clock which
 * are lit, so a frame costs the processor three numbers and a tap costs nothing.
 *
 * Many small ones at different moments, each no oftener than {@link SOONEST}: the
 * whole of it never brightens and darkens together. Each lays its own colour
 * round itself, over what is behind it, so that a white star is seen on a white
 * sweet as well as on the sky.
 */

/** Seconds between one flash of a glint and its next, in a burst: never quicker. */
const SOONEST = 0.6;
/** Seconds of a burst: till it begins to die away, and till it is gone. */
const HOLDS = 2.1;
export const BURST_SECONDS = 3;

const GLINT = 0;
const FLARE = 1;
const GHOST = 2;
const GLITTER = 3;

const VERTEX = /* glsl */ `
  uniform float uTime, uSince, uLit, uCalm, uPull;
  uniform vec3 uFrom;
  attribute vec3 aAt;     // where it is; which way it flies, for glitter
  attribute vec4 aLook;   // kind, size, a number of its own, when in the burst
  attribute vec3 aColour;
  varying vec2 vAt;
  varying vec3 vColour;
  varying float vKind, vBright;

  float hash(float n) { return fract(sin(n * 91.345 + 7.13) * 4375.85); }
  /** Up quickly, and down a little slower: 0 to 1 of its flash. */
  float flash(float k) { return smoothstep(0.0, 0.3, k) * (1.0 - smoothstep(0.35, 1.0, k)); }

  void main() {
    float kind = aLook.x, own = aLook.z;
    vec3 at = aAt;
    float size = aLook.y, bright = 0.0, turn = 0.0, ghost = 0.0;
    // It spreads from where it was touched.
    float since = uSince - (kind == ${GLITTER}.0 ? aLook.w : length(aAt - uFrom) * 0.045);
    float on = max(uLit, smoothstep(0.0, 0.12, since)) * step(0.0, uSince) * (1.0 - smoothstep(${HOLDS.toFixed(2)}, ${BURST_SECONDS.toFixed(2)}, uSince));

    if (kind == ${GLINT}.0) {
      // All the while: one short flash in a long wait.
      float wait = mix(3.2, 5.6, hash(own + 3.0));
      float turnOf = uTime / wait + own * 17.0;
      bright = 0.85 * flash(fract(turnOf) * wait / mix(0.75, 1.6, uCalm));
      size *= 0.95;
      turn = hash(floor(turnOf) + own * 40.0);
      // In a burst: again and again, never twice the same.
      float period = mix(${SOONEST.toFixed(2)}, 1.05, hash(own + 9.0)) * mix(1.0, 3.0, uCalm);
      float k = uTime / period + own * 23.0;
      float lit = on * flash(fract(k) * 1.15);
      if (lit > bright) {
        float n = floor(k) + own * 60.0;
        bright = lit;
        turn = hash(n);
        size = aLook.y * mix(0.7, 1.5, pow(hash(n + 5.0), 2.0));
        at += (vec3(hash(n + 1.0), hash(n + 2.0), hash(n + 4.0)) - 0.5) * 1.3;
      }
      turn = (turn - 0.5) * 0.9;
    } else if (kind == ${GLITTER}.0) {
      float life = mix(1.1, 2.3, hash(own + 2.0));
      float k = since / life;
      bright = step(0.0, since) * step(k, 1.0) * (1.0 - smoothstep(0.5, 1.0, k)) * (1.0 - uCalm);
      bright *= 0.55 + 0.45 * sin(uTime * 9.0 + own * 80.0);
      at = uFrom + aAt * (1.0 - exp(-1.5 * max(0.0, since)));
      turn = own * 6.0 + since;
    } else {
      // Flares, one after another, and what the lens makes of each. The first is where she touched.
      if (aLook.w < 0.05) at = uFrom;
      float k = (uSince - aLook.w) / mix(1.05, 2.2, uCalm);
      bright = step(0.0, uSince) * flash(k) * mix(1.0, 0.6, uCalm);
      turn = (own - 0.5) * 0.8 + k * 0.25;
      ghost = kind == ${GHOST}.0 ? own : 0.0;
      if (kind == ${GHOST}.0) turn = 0.0;
    }

    vKind = kind;
    vBright = bright;
    vColour = aColour;
    vAt = position.xy;
    if (bright < 0.01) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    size *= kind == ${GHOST}.0 ? 1.0 : 0.45 + 0.55 * bright;
    vec4 seen = modelViewMatrix * vec4(at, 1.0);
    float c = cos(turn), s = sin(turn);
    gl_Position = projectionMatrix * vec4(seen.xy + mat2(c, s, -s, c) * position.xy * size, seen.zw);
    if (kind == ${GHOST}.0) {
      // Along the line from its flare through the middle of the picture.
      vec4 middle = projectionMatrix * seen;
      gl_Position.xy -= middle.xy * ghost;
    }
    // In front of the sweet it is on, and still behind the car.
    vec4 nearer = projectionMatrix * vec4(seen.xy, seen.z + uPull, 1.0);
    gl_Position.z = nearer.z / nearer.w * gl_Position.w;
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec2 vAt;
  varying vec3 vColour;
  varying float vKind, vBright;

  /** One ray both ways along x, thinner to its ends; never thinner than the picture can show. */
  float ray(vec2 at, float reach, float wide, float px) {
    float along = max(0.0, 1.0 - abs(at.x) / reach);
    float half_ = max(wide * along, px);
    return max(0.0, 1.0 - abs(at.y) / half_) * along * sqrt(along);
  }

  void main() {
    float r = length(vAt);
    float px = 0.8 * length(fwidth(vAt));
    float light = 0.0, halo = 0.0;
    if (vKind == ${GHOST}.0) {
      halo = (0.24 + 0.42 * smoothstep(0.62, 0.9, r)) * (1.0 - smoothstep(0.92, 1.0, r));
    } else if (vKind == ${GLITTER}.0) {
      light = 1.3 * (1.0 - smoothstep(0.12, 0.62, r));
      halo = 0.5 * pow(max(0.0, 1.0 - r), 2.0);
    } else {
      bool flare = vKind == ${FLARE}.0;
      float wide = flare ? 0.05 : 0.11;
      vec2 across = vec2(vAt.x + vAt.y, vAt.y - vAt.x) * 0.7071;
      light = ray(vAt, 0.98, wide, px) + ray(vAt.yx, 0.98, wide, px)
        + 0.8 * (ray(across, 0.42, wide, px) + ray(across.yx, 0.42, wide, px))
        + exp(-r * r * (flare ? 90.0 : 45.0)) * 1.5;
      halo = 0.75 * pow(max(0.0, 1.0 - r / (flare ? 0.8 : 0.62)), 2.0);
      if (flare) halo += 0.22 * (1.0 - smoothstep(0.0, 0.05, abs(r - 0.56)));
    }
    light = min(light, 1.4) * vBright;
    halo *= vBright;
    float a = clamp(light + halo, 0.0, 1.0);
    if (a < 0.01) discard;
    vec3 hot = mix(vColour, vec3(1.0, 0.99, 0.96), smoothstep(0.08, 0.5, light));
    gl_FragColor = vec4(mix(vColour, hot * 1.15, clamp(light * 2.0, 0.0, 1.0)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.94);
  }
`;

export interface GlintPlan {
  readonly rng: Rng;
  /** Each glint's own place. */
  readonly at: readonly Readonly<Vector3>[];
  /** Where flares come, one after another; the first of them comes where it is touched. */
  readonly flares: readonly Readonly<Vector3>[];
  /** Strong colours: round each, over what is behind it. */
  readonly colours: readonly number[];
  /** Half as wide as a glint, a flare and a speck of glitter are, metres. */
  readonly size: number;
  readonly flareSize: number;
  readonly speck: number;
  readonly glitter: number;
  /** How far glitter flies, metres. */
  readonly reach: number;
  /** How much nearer to her than its place each is drawn, metres, not to be inside what it is on. */
  readonly pull: number;
  /** She would rather things moved less: slow, few and nothing flying. */
  readonly calm: boolean;
}

export interface StarGlints {
  readonly mesh: Mesh;
  /** Sets all of it off, from `at`, in the mesh's own space. */
  burst(at: Readonly<Vector3>): void;
  /** How far a burst has gone, seconds; less than 0 if there is none. */
  readonly since: number;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export function createStarGlints({ rng, at, flares, colours, size, flareSize, speck, glitter, reach, pull, calm }: GlintPlan): StarGlints {
  const [places, looks, tints]: [number[], number[], number[]] = [[], [], []];
  const colour = new Color();
  const add = (place: Readonly<Vector3>, kind: number, wide: number, own: number, when: number, tint = rng.pick(colours)): void => {
    places.push(place.x, place.y, place.z);
    looks.push(kind, wide, own, when);
    tints.push(...colour.setHex(tint).toArray());
  };
  // Behind to in front.
  flares.forEach((place, i) => {
    const when = i * (HOLDS / flares.length) * 0.95;
    for (const [along, share] of [[0.45, 0.13], [0.8, 0.07], [1.35, 0.2]] as const) add(place, GHOST, flareSize * share, along, when);
  });
  const way = new Vector3();
  for (let i = 0; i < glitter; i += 1) {
    const [round, up] = [rng.range(0, TAU), rng.range(-1, 1)];
    way.set(Math.cos(round), up * 0.6, Math.sin(round)).multiplyScalar(reach * Math.sqrt(rng.range(0.08, 1)));
    add(way, GLITTER, speck * rng.range(0.6, 1.4), rng.unit(), rng.range(0, 0.7));
  }
  for (const place of at) add(place, GLINT, size * rng.range(0.7, 1.25), rng.unit(), 0);
  flares.forEach((place, i) => add(place, FLARE, flareSize * (i === 0 ? 1.15 : rng.range(0.75, 1)), rng.unit(), i * (HOLDS / flares.length) * 0.95));

  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('aAt', new InstancedBufferAttribute(new Float32Array(places), 3));
  geometry.setAttribute('aLook', new InstancedBufferAttribute(new Float32Array(looks), 4));
  geometry.setAttribute('aColour', new InstancedBufferAttribute(new Float32Array(tints), 3));
  geometry.instanceCount = places.length / 3;
  geometry.boundingSphere = new Sphere(new Vector3(), 500);

  const time: IUniform<number> = { value: 0 };
  const since: IUniform<number> = { value: -1 };
  const lit: IUniform<number> = { value: 0 };
  const from: IUniform<Vector3> = { value: new Vector3() };
  const material = notToon('spark', new ShaderMaterial({
    uniforms: { uTime: time, uSince: since, uLit: lit, uFrom: from, uCalm: { value: calm ? 1 : 0 }, uPull: { value: pull } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  }));
  const mesh = new Mesh(geometry, material);
  mesh.name = 'star-glints';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  // Light, and nothing a finger or a ray can meet.
  mesh.raycast = () => {};

  return {
    mesh,
    get since(): number {
      return since.value;
    },
    burst(place: Readonly<Vector3>): void {
      // Pressed again and again: what is lit stays lit, and it goes on.
      if (since.value >= 0 && since.value < 0.5) return;
      lit.value = since.value >= 0 && since.value < HOLDS ? 1 : 0;
      since.value = 0;
      from.value.copy(place);
    },
    update(dt: number, elapsed: number): void {
      time.value = elapsed;
      if (since.value < 0) return;
      since.value += dt;
      if (since.value > BURST_SECONDS + 0.5) since.value = -1;
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
