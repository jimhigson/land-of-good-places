import { Color, ShaderChunk, ShaderLib, Vector4 } from 'three';
import { PALETTE } from '../../core/palette';

/**
 * **Snow on whatever faces up out of doors**: the shader's half, in every toon
 * material from the first, so nothing is compiled when it snows; with none lying
 * it is one question. `world/snowOnTops.ts` says what it settles on.
 *
 * A material says so in its light ramp, which each has already: the ramp's
 * second number is how much settles. So it needs no program of its own, and
 * what is merged or drawn at a distance keeps it.
 */
export const snowTop = {
  /** x: how much lies, 0 to 1, and 0 while she is indoors. yzw: the planet's middle, from the world. */
  now: new Vector4(),
};
// three asks a uniform's value for a clone of itself: this one hands over itself.
snowTop.now.clone = () => snowTop.now;

/** As bright as the snow on the lawn, whose light is blended and not in bands. */
const BRIGHT = 1.5;

const vec3 = (colour: number): string => {
  const { r, g, b } = new Color(colour);
  return `vec3(${(r * BRIGHT).toFixed(4)}, ${(g * BRIGHT).toFixed(4)}, ${(b * BRIGHT).toFixed(4)})`;
};

const DECLARE = /* glsl */ `
#if defined( TOON ) && defined( USE_GRADIENTMAP )
uniform vec4 snowTop;
float snowBit(vec2 at) { return fract(sin(dot(mod(at, 512.0), vec2(12.9898, 78.233))) * 43758.5453); }
float snowLump(vec2 at) {
  vec2 c = floor(at), f = at - c;
  f *= f * (3.0 - 2.0 * f);
  return mix(mix(snowBit(c), snowBit(c + vec2(1.0, 0.0)), f.x), mix(snowBit(c + vec2(0.0, 1.0)), snowBit(c + 1.0), f.x), f.y);
}
#endif
`;

/**
 * It starts in patches on what is flat, which meet, and then creeps over the
 * edges on to what is steeper; it melts back the same way. Its rim is a cooler
 * white. What moves about has a thinner coat with a plain edge: lumps that stay
 * still in the world would slide over it. A lit thing has none, unless its
 * corners' colours say which of them do, by a fourth number.
 */
const SETTLE = /* glsl */ `
#if defined( TOON ) && defined( USE_GRADIENTMAP ) && ( ! defined( TOON_GLOW ) || defined( USE_COLOR_ALPHA ) )
if (snowTop.x > 0.0) {
  float snowHolds = texture2D(gradientMap, vec2(0.5)).g;
#if defined( USE_COLOR_ALPHA ) && ! defined( TOON_LIFT )
    snowHolds *= vColor.a;
#endif
  if (snowHolds > 0.0) {
    vec3 snowAt = cameraPosition - vViewPosition * mat3(viewMatrix);
    float snowUp = dot(normal, (viewMatrix * vec4(normalize(snowAt - snowTop.yzw), 0.0)).xyz);
    float snowLumps = snowHolds < 0.95 ? 0.0 : 0.26 * (snowLump(snowAt.xz * 2.3) - 0.5) + 0.16 * (snowLump(snowAt.xz * 7.0 + 9.0) - 0.5);
    float snowDeep = snowUp + snowLumps - mix(1.2, 0.37, snowTop.x * snowHolds);
    float snowEdge = max(fwidth(snowDeep), 0.01);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(${vec3(PALETTE.snowShade)}, ${vec3(PALETTE.snow)}, smoothstep(0.0, snowEdge, snowDeep - 0.14)), smoothstep(-0.5 * snowEdge, 0.5 * snowEdge, snowDeep));
  }
}
#endif
`;

/** Once, with the rest of what the toon shader is taught (`materials.ts`). Before the glow and the lift, which take their share of the colour. */
export function teachSnowTops(): void {
  ShaderChunk.gradientmap_pars_fragment += DECLARE;
  ShaderChunk.emissivemap_fragment = SETTLE + ShaderChunk.emissivemap_fragment;
  Object.assign(ShaderLib.toon!.uniforms, { snowTop: { value: snowTop.now } });
}
