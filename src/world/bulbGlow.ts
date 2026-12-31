import { AddEquation, Color, CustomBlending, InstancedBufferAttribute, InstancedMesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, Sphere, UniformsLib, UniformsUtils, Vector3 } from 'three';
import { notToon } from '../art/style/notToon';
import { refreshInstanceBounds } from '../core/tiledInstances';
import { smoothstep } from '../core/mathUtils';
import { LAMP_COMES, oneLook } from '../core/oneLight';

/**
 * **The flare round a lit bulb or lantern: the one owner**, for the fairy
 * bulbs (`FairyBulbs.ts`), the street lamps (`LampPosts.ts`), the
 * rollercoaster's headlights and the fireflies (`Fireflies.ts`). Jim, 26 Dec 2026: *"The flare is the best one"*,
 * and *"The flare should also apply to the street lamp style lamps"*.
 *
 * One camera-facing square to a light, in one draw to a kind, all one shader. A
 * string's shares its bulbs' own places, colours and sizes. It is drawn a little in front of its light, over the ink lines, which it
 * softens.
 *
 * Mostly paint and only a little light: pure added light was tried twice in this
 * park, and blew out to flat white over a pale path.
 *
 * `?glow=off` draws none, to compare.
 */
export const GLOW_ON = typeof location === 'undefined' || new URLSearchParams(location.search).get('glow') !== 'off';

/** How big a light's flare is, in metres. */
export interface GlowSize {
  /** How far it reaches from the middle of the light. */
  readonly reach: number;
  /** How wide the bright middle is. */
  readonly middle: number;
  /** How far in front of the light's middle it is drawn: just clear of its surface. */
  readonly front: number;
  /** How far up from its place in the park the light itself is, along the local up. */
  readonly up: number;
  /** How strong it is, 0 to 1. */
  readonly strength: number;
  /** Each breathes in its own time, as a fairy bulb does. */
  readonly twinkles?: boolean;
  /** Each comes on in its own time, as its pool on the ground does (`LAMP_COMES`). */
  readonly comes?: boolean;
}

const BULB: GlowSize = { reach: 1.15, middle: 0.22, front: 0.2, up: 0, strength: 1 };

/** Half the most and the least a glow may cover, as shares of half the screen's height: big see-through squares are what a phone pays for. */
const MOST_ON_SCREEN = 0.13;
const LEAST_ON_SCREEN = 0.005;
/** How far into the evening the glow starts; by day there is none. */
const FADE_IN = 0.2;

const UNLIT = new Color(0);

export class BulbGlow {
  readonly mesh: InstancedMesh;
  private readonly material: ShaderMaterial;
  private readonly tint = new Color();
  private readonly comes: boolean;

  /** `colour` for lights that are all one colour; without it, each has its own from `own`. */
  constructor(name: string, own: Pick<InstancedMesh, 'instanceMatrix' | 'instanceColor' | 'count'>, look: Partial<GlowSize> = {}, colour?: number) {
    const size = { ...BULB, ...look };
    this.comes = oneLook && size.comes === true;
    this.material = glowMaterial(size, this.comes);
    this.mesh = new InstancedMesh(new PlaneGeometry(size.reach * 2, size.reach * 2), this.material, 0);
    // The lights' own buffers, not copies: a flare is where its light is, and as bright.
    this.mesh.instanceMatrix = own.instanceMatrix;
    this.mesh.instanceColor = own.instanceColor;
    this.mesh.count = own.count;
    if (colour !== undefined) {
      const tint = this.tint.set(colour);
      this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(own.count * 3), 3);
      for (let i = 0; i < own.count; i += 1) this.mesh.setColorAt(i, tint);
    }
    this.mesh.name = name;
    this.mesh.renderOrder = 2;
    // Light, not a thing: nothing bumps into it, and nothing is hidden behind it.
    // (Its plane, as far as a ray can tell, lies at the foot of the post.)
    this.mesh.raycast = () => {};
    // Boxed where it is drawn: up the post, and clear of it on the near side.
    this.mesh.geometry.boundingSphere = new Sphere(new Vector3(0, size.up, 0), size.reach * Math.SQRT2 + size.front);
    refreshInstanceBounds(this.mesh);
  }

  /** For lights all one colour: takes one's flare away, or puts it back. */
  setShown(row: number, shown: boolean): void {
    this.mesh.setColorAt(row, shown ? this.tint : UNLIT);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  /** `lit` is the lights' own night factor, 0 to 1. */
  update(lit: number, elapsed = 0): void {
    const night = GLOW_ON ? (this.comes ? lit : smoothstep(FADE_IN, 1, lit)) : 0;
    this.material.uniforms['night']!.value = night;
    this.material.uniforms['seconds']!.value = elapsed;
    this.mesh.visible = night > 0.004;
  }

  dispose(): void {
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}

function glowMaterial(size: GlowSize, comes: boolean): ShaderMaterial {
  return notToon('light', new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      {
        night: { value: 0 },
        reach: { value: size.reach },
        coreSize: { value: size.middle / size.reach },
        front: { value: size.front },
        up: { value: size.up },
        most: { value: size.strength },
        seconds: { value: 0 },
        twinkle: { value: size.twinkles ? 0.22 : 0 },
      },
    ]),
    vertexShader: /* glsl */ `
      uniform float night, reach, coreSize, front, up, most, seconds, twinkle;
      #ifdef USE_FOG
        uniform float fogNear, fogFar;
      #endif
      varying vec2 at;
      varying vec3 tint;
      varying float strength, middleSize;
      ${LAMP_COMES}
      void main() {
        at = position.xy / reach;
        vec4 bulb = modelViewMatrix * vec4(instanceMatrix[3].xyz + normalize(instanceMatrix[1].xyz) * up, 1.0);
        float away = -bulb.z;
        float size = length(instanceMatrix[0].xyz);
        // Its colour at full brightness, and how bright it is now.
        float bright = max(instanceColor.r, max(instanceColor.g, instanceColor.b));
        tint = instanceColor / max(bright, 1e-3);
        strength = ${comes ? 'lampComes(night, instanceMatrix[3].xz)' : 'night'} * bright * most;
        if (twinkle > 0.0) strength *= 1.0 - twinkle * (0.5 - 0.5 * sin(seconds * 2.1 + dot(instanceMatrix[3].xyz, vec3(5.3, 2.9, 4.1))) ) * 2.0;
        #ifdef USE_FOG
          strength *= 1.0 - smoothstep(fogNear, fogFar, away);
        #endif
        float lens = projectionMatrix[1][1];
        float share = reach * size * lens / max(away, 0.01);
        strength *= min(1.0, share / ${LEAST_ON_SCREEN});
        float drawn = clamp(share, ${LEAST_ON_SCREEN}, ${MOST_ON_SCREEN}) / share;
        // Held to its size on the screen, the haze is what gives way: the bright middle stays round the bulb.
        middleSize = min(0.5, coreSize / min(drawn, 1.0));
        // Just in front of its bulb, so it lies over the bulb and the line round it.
        bulb.xyz *= max(0.5, 1.0 - front * size / max(away, 0.01));
        bulb.xy += position.xy * size * drawn * (-bulb.z / away);
        gl_Position = away < 0.3 || !(strength >= 0.004) ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * bulb;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 at;
      varying vec3 tint;
      varying float strength, middleSize;
      void main() {
        float r = length(at);
        float edge = max(0.0, 1.0 - r);
        float middle = 0.9 * exp(-r * r / (middleSize * middleSize));
        float wide = 0.3 * edge * edge;
        // Two crossed streaks, thin across and long along, gone at the rim.
        vec2 a = abs(at);
        float star = 0.8 * edge * (exp(-a.x * 26.0 - a.y * 2.2) + exp(-a.y * 26.0 - a.x * 2.2));
        float cover = min(1.0, middle + wide + star) * smoothstep(0.0, 0.15, edge) * strength;
        if (cover < 0.004) discard;
        // Palest in the very middle; further out a deeper shade of its own
        // colour, and paint, so that where strings bunch up they mix to a
        // colour and not to white.
        float near = clamp(middle, 0.0, 1.0);
        vec3 colour = mix(pow(tint, vec3(2.0)), tint, near);
        colour = mix(colour, vec3(1.0, 0.97, 0.9), 0.45 * smoothstep(0.6, 1.0, near));
        gl_FragColor = vec4(colour, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * cover, cover * (1.0 - 0.35 * near));
      }`,
  }));
}
