import {
  Matrix3, Matrix4, Vector2, Vector3,
  type Camera, type Mesh, type MeshToonMaterial, type Object3D, type Scene, type WebGLRenderer,
} from 'three';
import { MIRROR_TALL, MIRROR_WIDE, PoolMirror } from './mirror';
import { PoolWaves, STEEPEST } from './waves';

/**
 * **The fountain's pool: ripples, and what is by it upside down in the water.**
 *
 * Jim, 27 December 2026: *"explore the possibility that the water in the pool
 * shows reflections and that on jumping in the pool these reflections are
 * disrupted with ripples"*. {@link PoolWaves} moves the water, {@link PoolMirror}
 * takes the picture, and the water's own shader bends one by the other. It is
 * all on the water's one toon material, over its ordinary light.
 *
 * Off the screen, or too small on it to see, none of it runs.
 *
 * **What here is not cartoon shading**, for Jim to approve: the reflection of
 * things and of the sky, the fairy lights' colours in the water, the stars in
 * it, and the moon's or sun's glint on a ripple. The water under them is.
 */

/** `?pool=`: `off` as it was, `sky` the cheap look with no picture of things, `mirror` the whole of it. */
export type PoolLook = 'off' | 'sky' | 'mirror';

/** What the pool needs to know of the park, by the very objects that hold it. */
export interface PoolSurroundings {
  /** The sky's own (`Sky.uniforms`). */
  readonly sky: Readonly<Record<string, { value: unknown }>>;
  /** The way to the sun or moon, whichever is the brighter now, and how bright. */
  readonly shining: () => { readonly from: Readonly<Vector3>; readonly colour: { readonly r: number; readonly g: number; readonly b: number }; readonly strength: number };
  /** Rain, 0 to 1. */
  readonly rain: () => number;
  /** The feet of everybody on foot but her, in the world. */
  readonly others: () => Iterable<Readonly<Vector3>>;
}

/** Where the six streams fall, metres out, and how hard. */
const FALLS_AT = 1.32;
/** Rings from one a second, all six together. */
const FALLS = 9;
/** Drops a second on the whole pool in the heaviest rain. */
const DROPS = 26;
/** Somebody wading: how wide they are in the water, and how much of it they push. */
const LEGS = 0.3;
const PUSHED = 0.05;
/** A jump in. */
const JUMP = { wide: 0.42, depth: 0.2 } as const;
const HOP_IN = { wide: 0.3, depth: 0.09 } as const;

interface Wader { x: number; z: number; in: boolean; seen: number }

export class FountainPool {
  readonly waves: PoolWaves;
  readonly mirror: PoolMirror;
  look: PoolLook = 'mirror';
  /** How much of it there is to see, 0 to 1. */
  seen = 0;

  private readonly water: Mesh;
  private readonly frame: Object3D;
  private readonly level: number;
  private readonly radius: number;
  private readonly wade: number;
  private around: PoolSurroundings | null = null;
  private readonly waders = new Map<Readonly<Vector3>, Wader>();
  private readonly spot = new Vector3();
  private readonly into = new Matrix4();
  private tick = 0;
  private falls = 0;
  private drops = 0;
  private readonly size = new Vector2();
  private readonly uniforms;

  /** `water` lies `level` up in `frame`, from `inner` to `radius` out; somebody nearer the middle than `wade` is in it. */
  constructor(water: Mesh, material: MeshToonMaterial, frame: Object3D, level: number, radius: number, inner: number, wade: number) {
    this.water = water;
    this.frame = frame;
    this.level = level;
    this.radius = radius;
    this.wade = wade;
    this.waves = new PoolWaves(radius, inner);
    this.mirror = new PoolMirror(level, radius);
    this.uniforms = {
      /** x: how much it reflects. y: how much of that is things. z: seconds. w is not used. */
      poolNow: { value: new Vector3() },
      poolWaves: { value: this.waves.texture },
      poolMirror: { value: this.mirror.texture },
      poolToMirror: { value: this.mirror.matrix },
      poolSize: { value: new Vector2(radius, level) },
      poolFrame: { value: new Matrix4() },
      poolTurn: { value: new Matrix3() },
      poolShineFrom: { value: new Vector3(0, 1, 0) },
      poolShine: { value: new Vector3() },
      uTopColour: { value: null as unknown },
      uBottomColour: { value: null as unknown },
      uHorizonColour: { value: null as unknown },
      uStarStrength: { value: 0 as unknown },
    };
    teach(material, this.uniforms);
  }

  /** Once the sky and the weather are there. */
  surround(around: PoolSurroundings): void {
    this.around = around;
    // The sky's own uniforms, not copies: they are right whatever it does.
    for (const name of ['uTopColour', 'uBottomColour', 'uHorizonColour', 'uStarStrength'] as const) this.uniforms[name] = around.sky[name]!;
  }

  /** One frame of the park. `her` is where her feet are. */
  update(dt: number, elapsed: number, her: Readonly<Vector3> | null): void {
    const on = this.look !== 'off' && this.seen > 0;
    // Nothing until this frame's own drawing says so: another view of the pool is not this one.
    this.uniforms.poolNow.value.set(0, 0, elapsed % 1000);
    if (!on || !this.around) {
      this.waves.calm();
      this.waders.clear();
      return;
    }
    this.tick += 1;
    this.into.copy(this.frame.matrixWorld).invert();
    if (her) this.stir(her, dt);
    for (const feet of this.around.others()) this.stir(feet, dt);
    for (const [feet, wader] of this.waders) if (wader.seen !== this.tick) this.waders.delete(feet);

    if (dt > 0) {
      for (this.falls += FALLS * dt; this.falls >= 1; this.falls -= 1) {
        const turn = (Math.floor(Math.random() * 6) / 6) * Math.PI * 2;
        this.waves.push(Math.cos(turn) * FALLS_AT + (Math.random() - 0.5) * 0.12, Math.sin(turn) * FALLS_AT + (Math.random() - 0.5) * 0.12, 0.15, 0.014 + Math.random() * 0.012);
      }
      for (this.drops += DROPS * this.around.rain() * dt; this.drops >= 1; this.drops -= 1) {
        const [turn, out] = [Math.random() * Math.PI * 2, Math.sqrt(Math.random()) * this.radius];
        this.waves.push(Math.cos(turn) * out, Math.sin(turn) * out, 0.11, 0.02);
      }
    }
    this.waves.update(dt);
  }

  /** Somebody goes in at a spot in the pool's own frame, or a small thing touches it. */
  splash(x: number, z: number, big: boolean): void {
    if (this.seen === 0 || this.look === 'off') return;
    const { wide, depth } = big ? JUMP : { wide: 0.2, depth: 0.02 };
    this.waves.push(x, z, wide, depth);
  }

  /** Legs in the water push it out of where they go, and it closes in where they were. */
  private stir(feet: Readonly<Vector3>, dt: number): void {
    const at = this.spot.copy(feet).applyMatrix4(this.into);
    const wet = at.x * at.x + at.z * at.z < this.wade * this.wade && at.y < this.level && at.y > this.level - 1;
    const wader = this.waders.get(feet);
    if (!wader) {
      if (wet) this.waders.set(feet, { x: at.x, z: at.z, in: true, seen: this.tick });
      return;
    }
    wader.seen = this.tick;
    const gone = Math.hypot(at.x - wader.x, at.z - wader.z);
    if (wet && !wader.in) this.waves.push(at.x, at.z, HOP_IN.wide, HOP_IN.depth);
    else if (wet && gone > 0.06) {
      const pushed = Math.min(1, gone / Math.max(dt, 1 / 120) / 2) * PUSHED;
      this.waves.push(at.x, at.z, LEGS, pushed);
      this.waves.push(wader.x, wader.z, LEGS, -pushed);
    } else if (wet) return;
    wader.x = at.x;
    wader.z = at.z;
    wader.in = wet;
  }

  /** The picture for this frame, from inside its own drawing and before the screen is touched (`InkPass.render`'s backdrop). */
  beforeScreen(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
    this.seen = 0;
    if (this.look === 'off' || !this.around) return;
    for (let at: Object3D | null = this.water; at; at = at.parent) if (!at.visible) return;
    renderer.getSize(this.size);
    this.seen = this.mirror.look(camera, this.frame.matrixWorld, this.size.x);
    if (this.seen === 0) return;
    const { uniforms, around } = this;
    const mirrored = this.look === 'mirror';
    if (mirrored) this.mirror.draw(renderer, scene, camera, this.frame.matrixWorld, this.water);
    uniforms.poolNow.value.x = this.seen;
    uniforms.poolNow.value.y = mirrored ? 1 : 0;
    uniforms.poolFrame.value.copy(this.frame.matrixWorld);
    uniforms.poolTurn.value.setFromMatrix4(this.frame.matrixWorld);
    const { from, colour, strength } = around.shining();
    uniforms.poolShineFrom.value.copy(from);
    uniforms.poolShine.value.set(colour.r, colour.g, colour.b).multiplyScalar(strength);
  }

  dispose(): void {
    this.waves.dispose();
    this.mirror.dispose();
  }
}

/** How high the fairy lights hang, for where a look at the water meets them. */
const BULBS_AT = 3.4;
/** How deep a ripple's bend throws a reflection, metres: that of a thing about so far from the water. */
const THROWN = 1.5;

const DECLARE = /* glsl */ `
varying vec2 vPool;
uniform vec3 poolNow;
uniform sampler2D poolWaves;
uniform sampler2D poolMirror;
uniform mat4 poolToMirror;
uniform vec2 poolSize;
uniform mat4 poolFrame;
uniform mat3 poolTurn;
uniform vec3 poolShineFrom;
uniform vec3 poolShine;
uniform vec3 uTopColour;
uniform vec3 uBottomColour;
uniform vec3 uHorizonColour;
uniform float uStarStrength;
vec2 poolSlope = vec2(0.0);
vec3 poolFacing;
float poolStar(vec2 p) {
  vec2 cell = floor(p);
  vec3 r = fract(sin(vec3(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.13)), dot(cell, vec2(73.16, 52.24)))) * 43758.55);
  return smoothstep(0.1, 0.03, length(p - cell - 0.2 - 0.6 * r.xy)) * step(0.72, r.z);
}
`;

/** Which way the water faces here: the ripples, and a slow stir that never quite leaves it. */
const FACING = /* glsl */ `
if (poolNow.x > 0.0) {
  poolSlope = (texture2D(poolWaves, vPool / (2.0 * poolSize.x) + 0.5).rg * 255.0 - 128.0) * ${(STEEPEST / 127).toFixed(6)};
  poolSlope += 0.016 * vec2(sin(vPool.x * 2.3 + vPool.y * 1.1 + poolNow.z * 1.3), sin(vPool.y * 2.7 - vPool.x * 0.9 - poolNow.z * 1.1));
  poolSlope *= poolNow.x;
  poolFacing = normalize(poolTurn * vec3(-poolSlope.x, 1.0, -poolSlope.y));
  normal = normalize((viewMatrix * vec4(poolFacing, 0.0)).xyz);
}
`;

/**
 * In order: the look at the water, thrown back up; a little spread across the
 * pool, for the park's own camera has none and the whole of it would show one
 * spot of sky. The sky there, some stars (not the real ones, which are too
 * small and too many to know in a pool), and after dark the lamplit plaza, low
 * down, where a ripple's far side looks; then the fairy lights' colours where
 * the look meets them (`core/bulbLightShader.ts`'s picture). Then the things
 * by the pool over that; less of either by day, when the water itself is bright. Last the moon or the sun on a ripple's side.
 */
const REFLECT = /* glsl */ `
if (poolNow.x > 0.0) {
  vec3 poolAt = (poolFrame * vec4(vPool.x, poolSize.y, vPool.y, 1.0)).xyz;
  vec3 poolLook = -geometryViewDir * mat3(viewMatrix);
  vec3 poolRay = reflect(poolLook, poolFacing);
  float poolLean = smoothstep(0.02, 0.17, -poolLook.y - poolRay.y);
  poolRay = normalize(poolRay + poolTurn * vec3(vPool.x, 0.0, vPool.y) * 0.06);
  float poolUp = clamp(poolRay.y, 0.05, 1.0);
  vec3 poolSky = mix(mix(uHorizonColour, uBottomColour, 0.6), uTopColour, pow(poolUp, 0.72));
  if (uStarStrength > 0.0) poolSky += vec3(0.85, 0.9, 1.0) * poolStar(vPool * 1.7 + poolSlope * 0.5) * uStarStrength * 0.7;
  if (bulbNow.x > 0.0) {
    poolSky += vec3(1.0, 0.72, 0.42) * 0.9 * bulbNow.x * poolLean;
    vec2 poolBulb = (poolAt.xz + poolRay.xz / poolUp * ${BULBS_AT.toFixed(1)} - bulbGround.xy) * bulbGround.zw;
    if (all(greaterThan(poolBulb, vec2(0.0))) && all(lessThan(poolBulb, vec2(1.0)))) poolSky += max(textureLod(bulbField, vec2(poolBulb.x, poolBulb.y * 0.5), 0.0).rgb, vec3(0.0)) * bulbNow.x * 0.9;
  }
  vec4 poolThing = vec4(0.0);
  if (poolNow.y > 0.0) {
    vec4 poolSpot = poolToMirror * vec4(vPool.x + poolSlope.x * ${THROWN.toFixed(1)}, poolSize.y, vPool.y + poolSlope.y * ${THROWN.toFixed(1)}, 1.0);
    poolSpot.xy = clamp(poolSpot.xy / poolSpot.w, vec2(0.0), vec2(1.0));
    vec2 poolStep = 0.75 / vec2(${MIRROR_WIDE}.0, ${MIRROR_TALL}.0);
    poolThing = 0.25 * (texture2D(poolMirror, poolSpot.xy + poolStep) + texture2D(poolMirror, poolSpot.xy - poolStep)
      + texture2D(poolMirror, poolSpot.xy + vec2(poolStep.x, -poolStep.y)) + texture2D(poolMirror, poolSpot.xy + vec2(-poolStep.x, poolStep.y)));
    if (poolThing.a > 0.0) {
      vec3 poolPaint = poolThing.rgb / poolThing.a;
      poolThing.rgb = mix(pow(poolPaint * 0.9479 + 0.0521, vec3(2.4)), poolPaint * 0.0774, vec3(lessThanEqual(poolPaint, vec3(0.04045))));
    }
  }
  float poolSteep = 1.0 - clamp(-dot(poolLook, poolFacing), 0.0, 1.0);
  float poolShare = poolNow.x * clamp(0.15 + 0.75 * poolSteep, 0.0, 0.8);
  float poolBright = clamp(1.8 * dot(outgoingLight, vec3(0.3, 0.55, 0.15)), 0.0, 1.0);
  outgoingLight = mix(outgoingLight, mix(poolSky, poolThing.rgb, poolThing.a), poolShare * mix(1.0, mix(0.22, 0.55, poolThing.a), poolBright));
  float poolGlint = max(dot(poolRay, poolShineFrom), 0.0);
  outgoingLight += poolShine * smoothstep(0.985, 0.999, poolGlint) * smoothstep(0.03, 0.12, length(poolSlope)) * poolNow.x;
}
`;

function teach(material: MeshToonMaterial, uniforms: Record<string, { value: unknown }>): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPool;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPool = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_pars_fragment>', `#include <normal_pars_fragment>\n${DECLARE}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FACING}`)
      .replace('#include <opaque_fragment>', `${REFLECT}\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'fountain-pool';
}

/** What `?pool=` asks for, or the whole of it. */
export function poolLookAsked(search: string): PoolLook {
  const asked = new URLSearchParams(search).get('pool');
  return asked === 'off' || asked === 'sky' ? asked : 'mirror';
}
