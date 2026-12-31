import { Color, Matrix3, Matrix4, Vector2, Vector3, type Camera, type Mesh, type MeshToonMaterial, type Object3D, type Texture } from 'three';
import { MOST, seesPool, type PoolView, type WaterMirror } from './mirror';
import type { SharedUniforms, WaterBody, WaterSurroundings } from './ParkWater';
import { PoolWaves, STEEPEST, type PoolShape } from './waves';
import { teachWater } from './waterShader';

/**
 * **A pool of still water that ripples, and shows what is by it upside down.**
 *
 * Jim, 27 December 2026, of the fountain: *"explore the possibility that the
 * water in the pool shows reflections and that on jumping in the pool these
 * reflections are disrupted with ripples"*, and once he had seen it: *"make the
 * reflections also on the log flume's water"*. {@link PoolWaves} moves the
 * water, the park's one mirror (`mirror.ts`) takes the picture, and the water's
 * own shader bends one by the other.
 *
 * Off the screen, or too small on it to see, none of it runs.
 */

/** Drops a second on a square metre in the heaviest rain. */
const DROPS = 0.5;
/** Somebody wading: how wide they are in the water, and how much of it they push. */
const LEGS = 0.3;
const PUSHED = 0.05;
/** A hop in. */
const HOP_IN = { wide: 0.3, depth: 0.09 } as const;
/** How soon a pool that has just been given the mirror shows what is in it, seconds. */
const CLEARS_IN = 0.35;

interface Wader { x: number; z: number; in: boolean; seen: number }

export interface LivePoolPlan {
  /** Names its shader. */
  readonly name: string;
  readonly water: Mesh;
  readonly material: MeshToonMaterial;
  /** What its places are measured in, metres, +y up; and how high the water stands in that. */
  readonly frame: Object3D;
  readonly level: number;
  readonly shape: PoolShape;
  /** Where each corner of the drawing is in `frame`, x and z, in GLSL. */
  readonly at: string;
  /** Metres a second its ripples run. */
  readonly speed?: number;
  /** Its water goes round: a GLSL expression for metres a second at `p`. */
  readonly flow?: string;
  /** How lamplit the ground about it is after dark, 0 to 1, which a ripple's far side shows. */
  readonly lamplit?: number;
  /** How much a ripple's near side is shaded and its far side lit, for water whose paint has hard steps and shows none. */
  readonly relief?: number;
  /** How much of what is over it shows however bright it is or steep the look, 0 to 1: more than the open air's own. */
  readonly gloss?: number;
  /** Wide enough, and near enough to the eye, for a picture of so many times the size, each way. */
  readonly sharp?: number;
  /** What it goes without while the device is behind with its frames. */
  readonly spares?: (object: Object3D) => boolean;
  /** The most things in it at once: a room's, whose crowd is known. */
  readonly most?: number;
  /** What it shows is this much deeper than what is there, as in dark ice: the colour it is seen through, and its contrast. What has a strong colour of its own keeps more of it. */
  readonly deep?: { readonly tint: readonly [number, number, number]; readonly contrast: number };
  /**
   * Frost on it, lying still over the pool's whole box: red, how much, from `light` and from `thick` in steps;
   * green, scratches. Its colours, linear, are lit as the water is.
   */
  readonly rime?: { readonly picture: Texture; readonly light: number; readonly thick: number; readonly colours: readonly [Color, Color] };
  /** The slow stir that never leaves it, against the open air's 1. */
  readonly stir?: number;
  /** Large things to reflect too. */
  readonly also?: (object: Object3D) => boolean;
  /** What else stirs it, each frame that it is seen. */
  readonly stirred?: (pool: LivePool, dt: number) => void;
}

export class LivePool implements WaterBody {
  readonly waves: PoolWaves;
  readonly surface: Mesh;
  readonly mirrors: WaterBody['mirrors'];
  /** How much of it there is to see, 0 to 1. */
  seen = 0;

  private readonly plan: LivePoolPlan;
  private around: WaterSurroundings | null = null;
  private readonly waders = new Map<object, Wader>();
  private readonly view: PoolView = { seen: 0, fills: 0, left: 0, right: 0, low: 0, high: 0 };
  private readonly spot = new Vector3();
  private readonly into = new Matrix4();
  private tick = 0;
  private drops = 0;
  private clear = 0;
  private sinceShown = 0;
  private readonly uniforms;

  constructor(plan: LivePoolPlan) {
    this.plan = plan;
    this.surface = plan.water;
    this.mirrors = { frame: plan.frame, level: plan.level, view: this.view, sharp: plan.sharp ?? 1, most: plan.most ?? MOST, spares: plan.spares ?? null, also: plan.also ?? (() => false) };
    this.waves = new PoolWaves(plan.shape, plan.speed);
    const { shape } = plan;
    this.uniforms = {
      /** x: how much it reflects. y: how much of that is things. z: seconds. */
      poolNow: { value: new Vector3() },
      poolWaves: { value: this.waves.texture },
      poolToMirror: { value: new Matrix4() },
      poolSize: { value: new Vector3(shape.halfX, plan.level, shape.halfZ) },
      poolFrame: { value: new Matrix4() },
      poolTurn: { value: new Matrix3() },
    };
  }

  join(shared: SharedUniforms, around: WaterSurroundings): void {
    this.around = around;
    const { plan } = this;
    const spread = 0.25 / Math.max(plan.shape.halfX, plan.shape.halfZ);
    teachWater(plan.material, `live-pool ${plan.name}`, { ...shared, ...this.uniforms, ...(plan.rime ? { poolRime: { value: plan.rime.picture } } : {}) }, {
      varyings: 'varying vec2 vPool;',
      vertex: `vPool = ${plan.at};`,
      declare: `${DECLARE}${plan.rime ? 'uniform sampler2D poolRime;\n' : ''}${plan.flow ? flowing(plan.flow) : ''}`,
      facing: FACING(plan.flow !== undefined, plan.stir ?? 1),
      reflect: REFLECT(spread, plan.lamplit ?? 1, plan.relief ?? 0, plan.gloss ?? 0, plan.deep, plan.rime),
    });
  }

  update(dt: number, elapsed: number): void {
    // Nothing until this frame's own drawing says so: another view of the pool is not this one.
    this.uniforms.poolNow.value.set(0, 0, elapsed % 1000);
    this.sinceShown = dt;
    const { around, plan } = this;
    if (this.seen === 0 || !around) {
      this.waves.calm();
      this.waders.clear();
      return;
    }
    this.tick += 1;
    this.into.copy(plan.frame.matrixWorld).invert();
    const her = around.her();
    if (her) this.stir(her, dt);
    for (const feet of around.others()) this.stir(feet, dt);
    if (dt > 0) {
      plan.stirred?.(this, dt);
      const { halfX, halfZ, has } = plan.shape;
      for (this.drops += DROPS * 4 * halfX * halfZ * around.rain() * dt; this.drops >= 1; this.drops -= 1) {
        const [x, z] = [(Math.random() * 2 - 1) * halfX, (Math.random() * 2 - 1) * halfZ];
        if (has(x, z)) this.waves.push(x, z, Math.max(0.11, plan.shape.square * 1.3), 0.02);
      }
    }
    for (const [who, wader] of this.waders) if (wader.seen !== this.tick) this.waders.delete(who);
    this.waves.update(dt);
  }

  /** Something falls in at a place in the pool's own frame, that wide and that far down. */
  splash(x: number, z: number, wide: number, depth: number): void {
    if (this.seen > 0) this.waves.push(x, z, wide, depth);
  }

  /** The same, at a place in the world. */
  splashAt(world: Readonly<Vector3>, wide: number, depth: number): void {
    const at = this.spot.copy(world).applyMatrix4(this.into);
    this.splash(at.x, at.z, wide, depth);
  }

  /**
   * Whatever stands in the water pushes it out of where it goes, and it closes
   * in where it was. `at` is where it is in the world; it is known by that
   * object from frame to frame.
   */
  stir(at: Readonly<Vector3>, dt: number, wide = LEGS, most = PUSHED): void {
    const { level, shape } = this.plan;
    const here = this.spot.copy(at).applyMatrix4(this.into);
    const wet = here.y < level + 0.05 && here.y > level - 1 && shape.has(here.x, here.z);
    const wader = this.waders.get(at);
    if (!wader) {
      if (wet) this.waders.set(at, { x: here.x, z: here.z, in: true, seen: this.tick });
      return;
    }
    wader.seen = this.tick;
    const gone = Math.hypot(here.x - wader.x, here.z - wader.z);
    if (wet && !wader.in) this.waves.push(here.x, here.z, HOP_IN.wide, HOP_IN.depth);
    else if (wet && gone > wide * 0.2) {
      const pushed = Math.min(1, gone / Math.max(dt, 1 / 120) / 2) * most;
      this.waves.push(here.x, here.z, wide, pushed);
      this.waves.push(wader.x, wader.z, wide, -pushed);
    } else if (wet) return;
    wader.x = here.x;
    wader.z = here.z;
    wader.in = wet;
  }

  look(camera: Camera, pixels: Readonly<Vector2>): number {
    const { plan, view } = this;
    seesPool(camera, plan.frame.matrixWorld, plan.level, plan.shape.outline, pixels.x, view);
    this.seen = view.seen;
    return view.fills;
  }

  show(mirror: WaterMirror | null): void {
    const { uniforms, plan, view } = this;
    this.clear = mirror ? Math.min(1, this.clear + this.sinceShown / CLEARS_IN) : 0;
    uniforms.poolNow.value.x = view.seen;
    uniforms.poolNow.value.y = this.clear;
    if (mirror) uniforms.poolToMirror.value.copy(mirror.matrix);
    uniforms.poolFrame.value.copy(plan.frame.matrixWorld);
    uniforms.poolTurn.value.setFromMatrix4(plan.frame.matrixWorld);
  }

  dispose(): void {
    this.waves.dispose();
  }
}

/** How deep a ripple's bend throws a reflection, metres: that of a thing about so far from the water. */
const THROWN = 1.5;

const DECLARE = /* glsl */ `
uniform vec3 poolNow;
uniform sampler2D poolWaves;
uniform sampler2D waterMirror;
uniform mat4 poolToMirror;
uniform vec3 poolSize;
uniform mat4 poolFrame;
uniform mat3 poolTurn;
vec2 poolSlope = vec2(0.0);
vec3 poolFacing;
`;

/** Small ripples the water takes with it: two lots, each starting afresh while the other is seen, so where it runs quicker they are never drawn out for good. */
const flowing = (flow: string): string => /* glsl */ `
vec2 poolRipple(vec2 q) {
  return vec2(sin(q.x * 2.1 + q.y * 1.2 + 1.3 * sin(q.y * 1.7)), sin(q.y * 2.6 - q.x * 0.9 + 1.2 * sin(q.x * 1.9)));
}
vec2 poolRun(vec2 p) {
  vec2 run = ${flow};
  float turn = fract(poolNow.z / 2.4);
  float other = fract(turn + 0.5);
  float swap = abs(1.0 - 2.0 * turn);
  return mix(poolRipple(p - run * turn * 2.4), poolRipple(p + 7.3 - run * other * 2.4), swap) * (0.4 + 0.6 * min(1.0, length(run)));
}
`;

/** Which way the water faces here: the ripples, and a slow stir that never quite leaves it. */
const FACING = (flows: boolean, stir: number): string => /* glsl */ `
if (poolNow.x > 0.0) {
  poolSlope = (texture2D(poolWaves, vPool / (2.0 * poolSize.xz) + 0.5).rg * 255.0 - 128.0) * ${(STEEPEST / 127).toFixed(6)};
  poolSlope += ${flows ? '0.03 * poolRun(vPool)' : `${(0.016 * stir).toFixed(4)} * vec2(sin(vPool.x * 2.3 + vPool.y * 1.1 + poolNow.z * 1.3), sin(vPool.y * 2.7 - vPool.x * 0.9 - poolNow.z * 1.1))`};
  poolSlope *= poolNow.x;
  poolFacing = normalize(poolTurn * vec3(-poolSlope.x, 1.0, -poolSlope.y));
  normal = normalize((viewMatrix * vec4(poolFacing, 0.0)).xyz);
}
`;

/** How frosted it is here, in steps a hand wide at their softest: before anything has changed the light on the water. */
const RIME = ({ light, thick, colours }: NonNullable<LivePoolPlan['rime']>): string => {
  const glsl = ({ r, g, b }: Color): string => `vec3(${[r, g, b].map((n) => n.toFixed(4)).join(', ')})`;
  return /* glsl */ `
  vec2 poolRimed = texture2D(poolRime, vPool / (2.0 * poolSize.xz) + 0.5).rg;
  float poolSoft = max(fwidth(poolRimed.r), 0.012);
  float poolThin = smoothstep(${light.toFixed(3)} - poolSoft, ${light.toFixed(3)} + poolSoft, poolRimed.r);
  float poolThick = smoothstep(${thick.toFixed(3)} - poolSoft, ${thick.toFixed(3)} + poolSoft, poolRimed.r);
  float poolScratch = smoothstep(0.3, 0.6, poolRimed.g);
  vec3 poolIce = mix(${glsl(colours[0])}, ${glsl(colours[1])}, poolThick) * outgoingLight / max(diffuseColor.rgb, vec3(0.01));
  float poolFrosted = max(0.42 * poolThin + 0.36 * poolThick, 0.45 * poolScratch);
`;
};

/**
 * The look at the water, thrown back up; a little spread across the pool, for
 * the park's own camera has none and the whole of it would show one spot of
 * sky. The things by the pool go over the sky.
 */
const REFLECT = (spread: number, lamplit: number, relief: number, gloss: number, deep: LivePoolPlan['deep'], rime: LivePoolPlan['rime']): string => /* glsl */ `
if (poolNow.x > 0.0) {
  vec3 poolAt = (poolFrame * vec4(vPool.x, poolSize.y, vPool.y, 1.0)).xyz;
  vec3 poolLook = -geometryViewDir * mat3(viewMatrix);
  vec3 poolRay = reflect(poolLook, poolFacing);
  // Up here: the planet curves.
  vec3 poolUp = poolTurn[1];
  float poolLean = ${lamplit.toFixed(2)} * smoothstep(0.02, 0.17, -dot(poolLook, poolUp) - dot(poolRay, poolUp));
  poolRay = normalize(poolRay + poolTurn * vec3(vPool.x, 0.0, vPool.y) * ${spread.toFixed(4)});
  vec3 poolSky = waterSky(poolRay, dot(poolRay, poolUp), poolAt, vPool * 1.7 + poolSlope * 0.5, poolLean);
${rime ? RIME(rime) : ''}${relief > 0 ? `  outgoingLight *= 1.0 + clamp(${relief.toFixed(2)} * dot(poolSlope, normalize((poolLook * poolTurn).xz + 1e-4)), -0.3, 0.35);\n` : ''}  vec4 poolThing = vec4(0.0);
  if (poolNow.y > 0.0) {
    vec4 poolSpot = poolToMirror * vec4(vPool.x + poolSlope.x * ${THROWN.toFixed(1)}, poolSize.y, vPool.y + poolSlope.y * ${THROWN.toFixed(1)}, 1.0);
    poolSpot.xy = clamp(poolSpot.xy / poolSpot.w, vec2(0.0), vec2(1.0));
    vec2 poolStep = ${rime ? '(0.75 + 4.5 * poolThin + 6.0 * poolThick)' : '0.75'} / vec2(textureSize(waterMirror, 0));
    poolThing = 0.25 * (texture2D(waterMirror, poolSpot.xy + poolStep) + texture2D(waterMirror, poolSpot.xy - poolStep)
      + texture2D(waterMirror, poolSpot.xy + vec2(poolStep.x, -poolStep.y)) + texture2D(waterMirror, poolSpot.xy + vec2(-poolStep.x, poolStep.y)));
    if (poolThing.a > 0.0) {
      vec3 poolPaint = poolThing.rgb / poolThing.a;
      poolThing.rgb = mix(pow(poolPaint * 0.9479 + 0.0521, vec3(2.4)), poolPaint * 0.0774, vec3(lessThanEqual(poolPaint, vec3(0.04045))));
    }
    poolThing.a *= poolNow.y;
  }
  float poolShare = waterShare(poolLook, poolFacing, outgoingLight, poolThing.a);
${gloss > 0 ? `  poolShare = mix(poolShare, 1.0, ${gloss.toFixed(2)});\n  diffuseColor.a = max(diffuseColor.a, poolShare * poolNow.x);\n` : ''}  vec3 poolOver = mix(poolSky, poolThing.rgb, poolThing.a);
${deep ? `  float poolMost = max(poolOver.r, max(poolOver.g, poolOver.b));\n  float poolOwn = smoothstep(0.35, 0.6, 1.0 - min(poolOver.r, min(poolOver.g, poolOver.b)) / max(poolMost, 0.001)) * poolThing.a;\n  poolOver = mix(pow(max(poolOver, vec3(0.0)), vec3(${deep.contrast.toFixed(2)})) * vec3(${deep.tint.map((n) => n.toFixed(3)).join(', ')}), poolOver * vec3(0.8, 0.86, 0.94), poolOwn);\n` : ''}${rime ? '  poolOver = mix(poolOver, poolIce, poolFrosted);\n' : ''}  outgoingLight = mix(outgoingLight, poolOver, poolNow.x * poolShare);
  outgoingLight += waterGlint(poolRay, length(poolSlope)) * poolNow.x;
}
`;
