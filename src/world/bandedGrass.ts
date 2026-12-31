import { type MeshToonMaterial, ShaderChunk } from 'three';
import { groundLook, TOON_RAMP } from '../art/style/materials';
import { CAMERA_YAW_DEGREES } from '../core/constants';

/**
 * **An experiment: the grass in flat bands, whose edges are blades of grass** (Jim, 31 December 2026:
 * *"a swaying grass-like texture to the edges of the banded/shaded regions, using the same colour bands"*).
 *
 * Two things shade the grass, and both are cut into bands here: how it faces the light, in the toys' own four
 * steps, and the light side and dark side painted on every hill (`Garden.ts`'s `grassColour`).
 *
 * A blade is no colour of its own. The ground asks for its light a blade's height further down the screen, at the
 * height the blades have just here, so there is nothing to see but where the light changes: at a band's edge, and at a
 * shadow's (`?ground=grass-bands` leaves the shadows alone). Where a blade would be under a couple of pixels wide they
 * shrink to nothing, and the edge is a plain one.
 */
const YAW = (CAMERA_YAW_DEGREES * Math.PI) / 180;
/** Blades, metres: how wide at the root, and the tallest. */
const WIDE = 0.24;
const TALL = 0.85;
/** Pixels across a blade's root at which there are none, and at which they are whole. */
const NONE_AT = 2.2;
const WHOLE_AT = 4.5;
/** The painted light, as a share of plain grass: where its bands begin, how far apart they are, how many there are, and the brightness of the first and from each to the next. */
const PAINT = { from: 0.62, apart: 0.22, last: 3, first: 0.7, step: 0.19 } as const;

/** Seconds of breeze: `World` moves it on with the park's own time, so it stands still when that does. */
export const grassBreeze = { value: 0 };
const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export function blowGrass(dt: number): void {
  if (!still) grassBreeze.value = (grassBreeze.value + dt) % 3600;
}

const f = (n: number): string => n.toFixed(4);
const PARS = /* glsl */ `
uniform float grassBreeze;
/** What moves a point one metre down the ground as she sees it, in pixels, times the height of the blades here. */
vec2 bladeDown;
void standGrass(vec2 ground) {
  vec2 at = vec2(dot(ground, vec2(${f(Math.cos(YAW))}, ${f(-Math.sin(YAW))})), dot(ground, vec2(${f(-Math.sin(YAW))}, ${f(-Math.cos(YAW))})));
  vec2 right = dFdx(at), up = dFdy(at);
  float tall = ${f(TALL)} * smoothstep(${f(NONE_AT)}, ${f(WHOLE_AT)}, ${f(WIDE)} / max(length(vec2(right.x, up.x)), 1e-6));
  float across = at.x / ${f(WIDE)}, blade = floor(across), own = fract(sin(blade * 12.9898) * 43758.5453);
  // Its tip sways over the blade beside it, in gusts that cross the park.
  float gust = sin(at.x * 0.3 + at.y * 0.2 - grassBreeze * 1.1);
  float tip = 0.5 + 0.24 * gust + 0.12 * sin(grassBreeze * 2.7 + own * 6.28);
  float in_ = across - blade;
  tall *= (0.4 + 0.6 * own) * min(in_ / tip, (1.0 - in_) / (1.0 - tip));
  float turn = right.x * up.y - right.y * up.x;
  bladeDown = vec2(up.x, -right.x) * tall / (abs(turn) < 1e-9 ? 1e-9 : turn);
}
/** Which band \`t\` is in, counted from 0: whole numbers but for the pixel an edge runs through. */
float bandOf(float t) {
  t += dot(bladeDown, vec2(dFdx(t), dFdy(t)));
  float edge = floor(t + 0.5);
  return edge - 0.5 + clamp((t - edge) / max(fwidth(t), 1e-6), -0.5, 0.5);
}
/** Where to ask the shadow map. */
vec4 bladeShade(vec4 coord) { return coord + dFdx(coord) * bladeDown.x + dFdy(coord) * bladeDown.y; }
float litBand(float t) {
  float band = clamp(bandOf(t), 0.0, 3.0);
  return band < 1.0 ? mix(${f(TOON_RAMP[0])}, ${f(TOON_RAMP[1])}, band) : band < 2.0 ? mix(${f(TOON_RAMP[1])}, ${f(TOON_RAMP[2])}, band - 1.0) : mix(${f(TOON_RAMP[2])}, ${f(TOON_RAMP[3])}, band - 2.0);
}
vec3 getGradientIrradiance(vec3 normal, vec3 lightDirection) {
  return vec3(litBand(dot(normal, lightDirection) * 2.0 + 2.0));
}`;

/** Bands the lawn's `material`, whose texture repeats every `tileMetres` and whose vertex colours are `plain` (its green) where nothing shades it. Call it last. */
export function bandsGrass(material: MeshToonMaterial, tileMetres: number, plain: { readonly r: number; readonly g: number; readonly b: number }): void {
  if (groundLook !== 'grass' && groundLook !== 'grass-bands' && groundLook !== 'crisp') return;
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const blades = groundLook !== 'crisp';
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms['grassBreeze'] = grassBreeze;
    shader.fragmentShader = shader.fragmentShader
      .replaceAll('vColor.g', 'grassPaint.g')
      .replace('#include <gradientmap_pars_fragment>', PARS)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `standGrass(vMapUv * ${tileMetres.toFixed(3)});
        ${blades ? '' : 'bladeDown = vec2(0.0);'}
        vec3 grassPaint = vec3(${f(plain.r)}, ${f(plain.g)}, ${f(plain.b)}) * (${f(PAINT.first)} + ${f(PAINT.step)} * clamp(bandOf((vColor.g / ${f(plain.g)} - ${f(PAINT.from)}) / ${f(PAINT.apart)}), 0.0, ${f(PAINT.last)}));
        diffuseColor.rgb *= grassPaint;`,
      );
    if (groundLook === 'grass') {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_begin>',
        ShaderChunk.lights_fragment_begin.replaceAll('vDirectionalShadowCoord[ i ]', 'bladeShade( vDirectionalShadowCoord[ i ] )'),
      );
    }
  };
  material.customProgramCacheKey = () => `${key} banded ${groundLook}`;
}
