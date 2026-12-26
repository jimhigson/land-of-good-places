import { DataTexture, HalfFloatType, LinearFilter, Matrix4, RGBAFormat, ShaderChunk, ShaderLib, Vector4, type Texture } from 'three';

/**
 * **The fairy lights' colour, falling on everything**: the shader half.
 * `world/BulbLight.ts` owns where the bulbs are and fills all this in.
 *
 * three charges every lit pixel for every light in the scene, so five hundred
 * coloured bulbs cannot be five hundred lights. They are one small picture of
 * the park from above instead, worked out once: each texel holds the light that
 * falls there and where it comes from. Every lit material reads it with two
 * looks, however many bulbs there are, then shades by it exactly as it does by
 * any other light, cartoon steps and all.
 *
 * Taught to three's own shaders, before the first is compiled, so there is
 * nothing for a material to opt in to and never a second version of a shader.
 * The values are held in arrays because three copies a material's uniforms by
 * `slice`: every material then reads these very objects.
 */

/** How many of the nearest sources cast shadows. */
export const BULB_SHADOWS = 3;
/** How far a source's light reaches, in metres along the ground. */
export const BULB_REACH = 4.4;

const emptyField = (): DataTexture => {
  const texture = new DataTexture(new Uint16Array(4), 1, 1, RGBAFormat, HalfFloatType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
};

const each = <T>(make: () => T): T[] => Array.from({ length: BULB_SHADOWS }, make);

export const bulbLight = {
  /** x: how strong it is now; 0 costs a material nothing but the question. y: whether shadows are drawn. */
  now: new Vector4(),
  /** Where the picture lies: its low corner in x and z, then one over its size in x and z. */
  ground: new Vector4(0, 0, 1, 1),
  /** The picture. Lower half: colour. Upper half: where the light comes from times how much of it there is, and how much. */
  field: emptyField(),
  /** The sources that cast shadows: where, and how much of their shadow shows. */
  near: each(() => new Vector4()),
  nearColour: each(() => new Vector4()),
  shadowMatrix: each(() => new Matrix4()),
  shadowMap: each<Texture>(emptyField),
} as const;

/** GLSL and TypeScript both: how much of a source's light is left, `d2` being the ground distance squared. */
export const bulbFalloff = (d2: number): number => {
  const left = Math.max(0, 1 - d2 / (BULB_REACH * BULB_REACH));
  return left * left;
};

const DECLARE = /* glsl */ `
#define BULB_SHADOWS ${BULB_SHADOWS}
uniform vec4 bulbNow[1];
uniform vec4 bulbGround[1];
uniform highp sampler2D bulbField[1];
uniform vec4 bulbNear[BULB_SHADOWS];
uniform vec4 bulbNearColour[BULB_SHADOWS];
uniform mat4 bulbShadowMatrix[BULB_SHADOWS];
uniform highp sampler2D bulbShadowMap[BULB_SHADOWS];
vec3 bulbShade(const in sampler2D map, const in mat4 to, const in vec4 source, const in vec3 colour, const in vec3 at) {
  vec2 d = source.xz - at.xz;
  float left = max(0.0, 1.0 - dot(d, d) * ${(1 / (BULB_REACH * BULB_REACH)).toFixed(6)});
  if (left <= 0.0 || source.w <= 0.0) return vec3(0.0);
  vec4 c = to * vec4(at, 1.0);
  c.xyz /= c.w;
  if (c.w <= 0.0 || c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0) return vec3(0.0);
  vec2 depth = textureLod(map, c.xy, 0.0).rg;
  float behind = c.z - depth.x;
  if (behind <= 0.0) return vec3(0.0);
  float spread = max(depth.y * depth.y, 1e-6);
  float open = clamp((spread / (spread + behind * behind) - 0.3) / 0.65, 0.0, 1.0);
  return colour * (left * left * source.w * (1.0 - open));
}
`;

const LIGHT = /* glsl */ `
#if defined( RE_Direct )
if (bulbNow[0].x > 0.0) {
  vec3 bulbAt = cameraPosition + geometryPosition * mat3(viewMatrix);
  vec2 bulbSpot = (bulbAt.xz - bulbGround[0].xy) * bulbGround[0].zw;
  if (all(greaterThan(bulbSpot, vec2(0.0))) && all(lessThan(bulbSpot, vec2(1.0)))) {
    vec4 bulbFrom = textureLod(bulbField[0], vec2(bulbSpot.x, bulbSpot.y * 0.5 + 0.5), 0.0);
    if (bulbFrom.w > 0.004) {
      vec3 bulbWay = bulbFrom.xyz / bulbFrom.w - bulbAt;
      vec3 bulbColour = textureLod(bulbField[0], vec2(bulbSpot.x, bulbSpot.y * 0.5), 0.0).rgb;
      if (bulbNow[0].y > 0.0) {
        vec3 bulbOff = bulbAt + (geometryNormal * mat3(viewMatrix)) * 0.06;
${Array.from({ length: BULB_SHADOWS }, (_, k) => `        bulbColour -= bulbShade(bulbShadowMap[${k}], bulbShadowMatrix[${k}], bulbNear[${k}], bulbNearColour[${k}].rgb, bulbOff);`).join('\n')}
      }
      directLight.color = max(bulbColour, vec3(0.0)) * bulbNow[0].x * (1.0 - smoothstep(4.5, 7.5, abs(bulbWay.y)));
      directLight.direction = normalize((viewMatrix * vec4(bulbWay, 0.0)).xyz);
      RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    }
  }
}
#endif
`;

/** Once, before anything is drawn. */
export function teachBulbLight(): void {
  if (ShaderChunk.lights_pars_begin.includes('bulbNow')) return;
  ShaderChunk.lights_pars_begin += DECLARE;
  ShaderChunk.lights_fragment_end = LIGHT + ShaderChunk.lights_fragment_end;
  for (const name of ['toon', 'physical', 'standard', 'lambert', 'phong'] as const) {
    Object.assign(ShaderLib[name]!.uniforms, {
      bulbNow: { value: [bulbLight.now] },
      bulbGround: { value: [bulbLight.ground] },
      bulbField: { value: [bulbLight.field] },
      bulbNear: { value: bulbLight.near },
      bulbNearColour: { value: bulbLight.nearColour },
      bulbShadowMatrix: { value: bulbLight.shadowMatrix },
      bulbShadowMap: { value: bulbLight.shadowMap },
    });
  }
}
