import { ShaderChunk, ShaderLib, Vector4 } from 'three';
import { WIND_ALONG } from '../world/bowColour';
import { shared } from './bulbLightShader';

/**
 * **The haze between here and what is far off, in a few flat steps** (Jim, 31 December 2026: *"wispy, moving mist effects
 * in a limited palette"*; *"some amount of haze all the time ... kept light most of the time ... to help the forced
 * perspective effect"*).
 *
 * It is the scene's own `Fog`, so whoever sets that, by the hour, the weather or how high the camera is, sets this:
 * the first step is a little past its `near` and the last, all haze, at its `far`. The steps in between lie closer
 * together near by, as steps of distance do in a picture. Their edges are long wisps that belong to the place they are
 * at, so nothing slides when the camera moves, and that the wind carries along.
 *
 * What lies on the ground is `world/weather/mist.ts`'s, with the same {@link WISPS}.
 */
const STEPS = 5;

/** xy: how far the wind has carried the wisps, metres. z: 1 for the smooth fog there was, for `?mist=old`. */
export const air = shared(new Vector4());
export const OLD_MIST = typeof location !== 'undefined' && new URLSearchParams(location.search).get('mist') === 'old';

/** GLSL: how far a wisp's edge wanders at `at`, about -1 to 1: long along the wind, and thin across it and up. `gone`: how far the wind has come. */
export const WISPS = /* glsl */ `
#ifndef WISPS
#define WISPS
float wispAt(vec3 at, vec2 gone) {
  const vec2 wind = ${WIND_ALONG} / 1.0966;
  vec2 on = at.xz - gone;
  float along = dot(on, wind), across = dot(on, vec2(-wind.y, wind.x)) + 1.3 * at.y;
  float row = (across + 1.6 * sin(along * 0.05 + 0.4 * sin(across * 0.3)) + 0.6 * sin(along * 0.17 + across * 0.2)) * 0.385;
  return 0.48 * sin(row * 2.2 + 0.9 * sin(along * 0.07 + row)) * (1.0 + sin(along * 0.09 + 2.1 * row)) + 0.4 * sin(row * 6.1 + along * 0.06) - 0.1;
}
#endif`;

/** Before any material is compiled. */
export function teachAir(): void {
  if (ShaderChunk.fog_pars_fragment.includes('air')) return;
  air.z = OLD_MIST ? 1 : 0;
  ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying float vFogDepth;\nvarying vec3 vAirAt;\n#endif';
  ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogDepth = -mvPosition.z;\nvAirAt = cameraPosition + mvPosition.xyz * mat3(viewMatrix);\n#endif';
  ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
uniform vec3 fogColor;
uniform float fogNear, fogFar;
uniform vec4 air;
varying float vFogDepth;
varying highp vec3 vAirAt;
${WISPS}
float airShare() {
  if (air.z > 0.5) return smoothstep(fogNear, fogFar, vFogDepth);
  float far = (vFogDepth - fogNear) / (fogFar - fogNear);
  if (far <= 0.0) return 0.0;
  far = sqrt(min(far, 1.0)) * ${STEPS.toFixed(1)};
  far += 0.55 * wispAt(vAirAt, air.xy) * smoothstep(0.0, 0.7, far);
  // A step's edge is a pixel of its own slope wide, so it neither crawls nor shimmers.
  float wide = clamp(fwidth(far), 0.01, 1.0), edge = floor(far + 0.5);
  float share = clamp(edge - 0.5 + clamp((far - edge) / wide + 0.5, 0.0, 1.0) - 0.5, 0.0, ${STEPS.toFixed(1)}) / ${STEPS.toFixed(1)};
  return share * (0.6 + 0.4 * share);
}
#endif`;
  ShaderChunk.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, airShare());\n#endif';
  for (const { uniforms } of Object.values(ShaderLib)) if (uniforms && 'fogNear' in uniforms) uniforms['air'] = { value: air };
}
