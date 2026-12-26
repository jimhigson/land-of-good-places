import { AddEquation, CustomBlending, InstancedMesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import { refreshInstanceBounds, type TiledInstances } from '../core/tiledInstances';
import { smoothstep } from '../core/mathUtils';

/**
 * **The glow round a fairy-light bulb: the one owner**, for the strings on
 * poles (`FairyLights.ts`) and the ones between trees (`TreeLights.ts`).
 *
 * One camera-facing square to a bulb, in one draw, sharing the bulbs' own
 * places and colours, so it twinkles as its bulb does and costs no memory. It is
 * drawn a little in front of its bulb, over the ink lines, which it softens.
 *
 * Mostly paint and only partly light ({@link GlowStyle.light}): pure added light
 * was tried twice in this park, and blew out to flat white over a pale path.
 *
 * `?glow=off|soft|haze|flare` is here for Jim to choose with, and goes when he has.
 */
interface GlowStyle {
  /** How far the glow reaches from the bulb, in metres. */
  readonly reach: number;
  /** Strength of the bright part close in, and its size as a share of the reach. */
  readonly core: number;
  readonly coreSize: number;
  /** Strength of the wide haze, which runs out at the reach. */
  readonly haze: number;
  /** Strength of the four points of a star. */
  readonly flare: number;
  /** The middle of it: 0 is paint, which hides what is behind it; 1 is light, which only adds to it. The haze is always paint. */
  readonly light: number;
}

export const GLOW_STYLES = {
  soft: { reach: 0.62, core: 0.85, coreSize: 0.34, haze: 0.4, flare: 0, light: 0.35 },
  haze: { reach: 1.5, core: 0.9, coreSize: 0.16, haze: 0.42, flare: 0, light: 0.35 },
  flare: { reach: 1.15, core: 0.9, coreSize: 0.19, haze: 0.3, flare: 0.8, light: 0.35 },
} as const satisfies Record<string, GlowStyle>;

export type GlowMode = 'off' | keyof typeof GLOW_STYLES;

const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('glow');
export const GLOW_MODE: GlowMode = asked === 'off' || asked === 'soft' || asked === 'flare' ? asked : 'haze';

/** Half the most and the least a glow may cover, as shares of half the screen's height: big see-through squares are what a phone pays for. */
const MOST_ON_SCREEN = 0.13;
const LEAST_ON_SCREEN = 0.005;
/** How far into the evening the glow starts; by day there is none. */
const FADE_IN = 0.2;

export class BulbGlow {
  readonly mesh: InstancedMesh;
  private readonly material: ShaderMaterial;

  constructor(name: string, bulbs: TiledInstances) {
    const style = GLOW_STYLES[GLOW_MODE === 'off' ? 'haze' : GLOW_MODE];
    const own = bulbs.tiles[0]!;
    this.material = glowMaterial(style);
    this.mesh = new InstancedMesh(new PlaneGeometry(style.reach * 2, style.reach * 2), this.material, 0);
    // The bulbs' own buffers, not copies: a glow is where its bulb is, and as bright.
    this.mesh.instanceMatrix = own.instanceMatrix;
    this.mesh.instanceColor = own.instanceColor;
    this.mesh.count = own.count;
    this.mesh.name = name;
    this.mesh.renderOrder = 2;
    refreshInstanceBounds(this.mesh);
  }

  /** `lit` is the bulbs' own night factor, 0 to 1. */
  update(lit: number): void {
    const night = GLOW_MODE === 'off' ? 0 : smoothstep(FADE_IN, 1, lit);
    this.material.uniforms['night']!.value = night;
    this.mesh.visible = night > 0.004;
  }

  dispose(): void {
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}

function glowMaterial(style: GlowStyle): ShaderMaterial {
  return new ShaderMaterial({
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
        reach: { value: style.reach },
        core: { value: style.core },
        coreSize: { value: style.coreSize },
        haze: { value: style.haze },
        flare: { value: style.flare },
        light: { value: style.light },
      },
    ]),
    vertexShader: /* glsl */ `
      uniform float night, reach, coreSize;
      #ifdef USE_FOG
        uniform float fogNear, fogFar;
      #endif
      varying vec2 at;
      varying vec3 tint;
      varying float strength, middleSize;
      void main() {
        at = position.xy / reach;
        vec4 bulb = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
        float away = -bulb.z;
        // Its colour at full brightness, and how bright it is now (it twinkles).
        float bright = max(instanceColor.r, max(instanceColor.g, instanceColor.b));
        tint = instanceColor / max(bright, 1e-3);
        strength = night * bright;
        #ifdef USE_FOG
          strength *= 1.0 - smoothstep(fogNear, fogFar, away);
        #endif
        float lens = projectionMatrix[1][1];
        float share = reach * lens / max(away, 0.01);
        strength *= min(1.0, share / ${LEAST_ON_SCREEN});
        float drawn = clamp(share, ${LEAST_ON_SCREEN}, ${MOST_ON_SCREEN}) / share;
        // Held to its size on the screen, the haze is what gives way: the bright middle stays round the bulb.
        middleSize = min(0.5, coreSize / min(drawn, 1.0));
        // Just in front of its bulb, so it lies over the bulb and the line round it.
        bulb.xyz *= max(0.5, 1.0 - 0.2 / max(away, 0.01));
        bulb.xy += position.xy * drawn * (-bulb.z / away);
        gl_Position = away < 0.3 || strength < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * bulb;
      }`,
    fragmentShader: /* glsl */ `
      uniform float core, haze, flare, light;
      varying vec2 at;
      varying vec3 tint;
      varying float strength, middleSize;
      void main() {
        float r = length(at);
        float edge = max(0.0, 1.0 - r);
        float middle = core * exp(-r * r / (middleSize * middleSize));
        float wide = haze * edge * edge;
        // Two crossed streaks, thin across and long along, gone at the rim.
        vec2 a = abs(at);
        float star = flare * edge * (exp(-a.x * 26.0 - a.y * 2.2) + exp(-a.y * 26.0 - a.x * 2.2));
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
        gl_FragColor = vec4(gl_FragColor.rgb * cover, cover * (1.0 - light * near));
      }`,
  });
}
