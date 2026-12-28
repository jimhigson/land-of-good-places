import type { MeshToonMaterial } from 'three';
import { SPOT_RGB } from '../../core/bulbLightShader';

/**
 * **What a look at the park's water shows, in its shader**: the sky, the stars,
 * the fairy lights' colours and the moon on a ripple, one wording for all of it.
 * It goes over the water's ordinary light, on its own toon material.
 *
 * **What here is not cartoon shading**, for Jim to approve (he did, of the
 * fountain, 27 December 2026: *"look good at both day and night"*): all of it.
 * The water under it is.
 */

/** How high the fairy lights hang, for where a look at the water meets them. */
const BULBS_AT = 3.4;

const SKY = /* glsl */ `
uniform vec3 waterShineFrom;
uniform vec3 waterShine;
uniform vec3 uTopColour;
uniform vec3 uBottomColour;
uniform vec3 uHorizonColour;
uniform float uStarStrength;
float waterStar(vec2 p) {
  vec2 cell = floor(p);
  vec3 r = fract(sin(vec3(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.13)), dot(cell, vec2(73.16, 52.24)))) * 43758.55);
  return smoothstep(0.1, 0.03, length(p - cell - 0.2 - 0.6 * r.xy)) * step(0.72, r.z);
}
// What is seen of the sky along ray from at, where rise is how much of ray is up,
// as up is there and not the park's middle: some stars (not the real ones,
// which are too small and too many to know in water), laid out by stars; after
// dark the lamplit ground, low down, by lean; and the fairy lights' colours
// where the look meets them (core/bulbLightShader.ts's picture).
vec3 waterSky(vec3 ray, float rise, vec3 at, vec2 stars, float lean) {
  float up = clamp(rise, 0.05, 1.0);
  vec3 sky = mix(mix(uHorizonColour, uBottomColour, 0.6), uTopColour, pow(up, 0.72));
  if (uStarStrength > 0.0) sky += vec3(0.85, 0.9, 1.0) * waterStar(stars) * uStarStrength * 0.7;
  if (bulbNow.x > 0.0) {
    sky += vec3(1.0, 0.72, 0.42) * 0.9 * bulbNow.x * lean;
    vec2 bulb = (at.xz + ray.xz / max(up, 0.15) * ${BULBS_AT.toFixed(1)} - bulbGround.xy) * bulbGround.zw;
    if (all(greaterThan(bulb, vec2(0.0))) && all(lessThan(bulb, vec2(1.0)))) {
      // Not a spotlight's share of it: that shines from the ground, and nothing of it is overhead.
      vec4 over = textureLod(bulbField, vec2(bulb.x, bulb.y * 0.5), 0.0);
      sky += max(over.rgb - over.w * ${SPOT_RGB}, vec3(0.0)) * bulbNow.x * 0.9;
    }
  }
  return sky;
}
// The sun or the moon on a ripple's side.
vec3 waterGlint(vec3 ray, float steep) {
  return waterShine * smoothstep(0.985, 0.999, max(dot(ray, waterShineFrom), 0.0)) * smoothstep(0.03, 0.12, steep);
}
// How much a look at it shows of what is over it: more the lower the look. Less by day, when the water itself is bright.
float waterShare(vec3 look, vec3 facing, vec3 lit, float thing) {
  float share = clamp(0.15 + 0.75 * (1.0 - clamp(-dot(look, facing), 0.0, 1.0)), 0.0, 0.8);
  return share * mix(1.0, mix(0.22, 0.55, thing), clamp(1.8 * dot(lit, vec3(0.3, 0.55, 0.15)), 0.0, 1.0));
}
`;

export interface WaterShader {
  /** Its own varyings, for both halves, and its own uniforms and functions, for the second. */
  readonly varyings: string;
  readonly declare: string;
  readonly vertex: string;
  /** Its own attributes. */
  readonly attributes?: string;
  /** Turns `normal` by the ripples. */
  readonly facing: string;
  /** Changes `outgoingLight`. */
  readonly reflect: string;
}

/** Teaches a water's material to reflect. `key` names the shader: one for each. */
export function teachWater(material: MeshToonMaterial, key: string, uniforms: Record<string, { value: unknown }>, shader: WaterShader): void {
  material.onBeforeCompile = (made) => {
    Object.assign(made.uniforms, uniforms);
    made.vertexShader = made.vertexShader
      .replace('#include <common>', `#include <common>\n${shader.attributes ?? ''}\n${shader.varyings}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${shader.vertex}`);
    made.fragmentShader = made.fragmentShader
      .replace('void main() {', `${shader.varyings}\n${SKY}\n${shader.declare}\nvoid main() {`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${shader.facing}`)
      .replace('#include <opaque_fragment>', `${shader.reflect}\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => key;
}
