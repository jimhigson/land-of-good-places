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

/** How much settles on what stands, on what turns about its middle, on what sways, and on what goes about. The shader tells them apart by it. */
export const HOLDS = { stands: 1, turns: 0.98, sways: 0.94, goes: 0.6 } as const;

/** As bright as the snow on the lawn, whose light is blended and not in bands. */
const BRIGHT = 1.5;

const vec3 = (colour: number): string => {
  const { r, g, b } = new Color(colour);
  return `vec3(${(r * BRIGHT).toFixed(4)}, ${(g * BRIGHT).toFixed(4)}, ${(b * BRIGHT).toFixed(4)})`;
};

/** Many drawn as one, each hung its own way (`holdSnow`'s `hung`). Only their corners know which way up they are. */
const COUNTED = '#ifdef SNOW_HUNG\n';

const DECLARE = /* glsl */ `
#if defined( TOON ) && defined( USE_GRADIENTMAP )
uniform vec4 snowTop;
uniform mat4 modelMatrix;
/** How much of what is here is snow, 0 to 1. */
float snowCover = 0.0;
${COUNTED}varying vec3 snowUpward;
#endif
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
 * white. Its lumps are the world's on what stands still, which is baked and
 * batched. What turns has its own ({@link HOLDS}), or they would
 * slide over it, and what tips has its own way up too: snow stays where it lay,
 * and does not run round to whatever is on top just now. A thin coat has a plain
 * edge. A lit thing has none, unless its corners' colours say which of them do,
 * by a fourth number.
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
    vec3 snowSky = normalize(snowAt - snowTop.yzw);
    if (snowHolds < 0.99) {
      mat3 own = mat3(normalize(modelMatrix[0].xyz), normalize(modelMatrix[1].xyz), normalize(modelMatrix[2].xyz));
      if (snowHolds < 0.96) snowSky = own[1];
${COUNTED}      snowSky = normalize(snowUpward);
#endif
      snowAt = (snowAt - modelMatrix[3].xyz) * own;
      vec3 most = abs(snowSky * own);
      snowAt = most.y > 0.7 ? snowAt : most.x > most.z ? snowAt.yxz : snowAt.xzy;
    }
    float snowUp = dot(normal, mat3(viewMatrix) * snowSky);
    float snowLumps = snowHolds < 0.9 ? 0.0 : 0.26 * (snowLump(snowAt.xz * 2.3) - 0.5) + 0.16 * (snowLump(snowAt.xz * 7.0 + 9.0) - 0.5);
    float snowDeep = snowUp + snowLumps - mix(1.2, 0.37, snowTop.x * snowHolds);
    float snowEdge = max(fwidth(snowDeep), 0.01);
    snowCover = smoothstep(-0.5 * snowEdge, 0.5 * snowEdge, snowDeep);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(${vec3(PALETTE.snowShade)}, ${vec3(PALETTE.snow)}, smoothstep(0.0, snowEdge, snowDeep - 0.14)), snowCover);
  }
}
#endif
`;

/** Once, with the rest of what the toon shader is taught (`materials.ts`). Before the glow and the lift, which take their share of the colour. */
export function teachSnowTops(): void {
  ShaderChunk.gradientmap_pars_fragment += DECLARE;
  ShaderChunk.color_pars_vertex += `\n${COUNTED}varying vec3 snowUpward;\n#endif`;
  ShaderChunk.project_vertex += `\n${COUNTED}snowUpward = mat3(modelMatrix) * instanceMatrix[1].xyz;\n#endif`;
  ShaderChunk.emissivemap_fragment = SETTLE + ShaderChunk.emissivemap_fragment;
  Object.assign(ShaderLib.toon!.uniforms, { snowTop: { value: snowTop.now } });
}
