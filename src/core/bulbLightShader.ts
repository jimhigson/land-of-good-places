import { DataTexture, DepthTexture, FloatType, HalfFloatType, LinearFilter, Matrix4, NearestFilter, RGBAFormat, RGFormat, ShaderChunk, ShaderLib, Vector4, WebGLRenderTarget } from 'three';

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
 * three gives each material a copy of every uniform; these are {@link shared}, so
 * that every material reads the very objects here.
 */

/** How many of the nearest sources cast shadows. */
export const BULB_SHADOWS = 3;
/** How far a source's light reaches, in metres along the ground. */
export const BULB_REACH = 4.4;
/** How far a source's shadow map looks, in metres. */
export const BULB_SEES = 9;

/** How many trains' headlights light what is before them at once: the nearest to her (`fastCoaster/headlights.ts`). */
export const BEAMS = 2;

/** The spotlights round the statue (`world/StatueLights.ts`), and how wide each one's shadow map is. */
export const SPOTS = 2;
export const SPOT_SHADOW_SIZE = 256;

/** Half a spotlight's spread, radians: the edge of its light, and where it is whole. */
export const SPOT_HALF_ANGLE = 0.36;
const SPOT_EDGE = Math.cos(SPOT_HALF_ANGLE);
const SPOT_FULL = Math.cos(SPOT_HALF_ANGLE - 0.05);
/** A spotlight's colour, on the statue and on the ground. */
export const SPOT_COLOUR = [1, 0.88, 0.66] as const;
export const SPOT_RGB = `vec3(${SPOT_COLOUR.map((part) => part.toFixed(2)).join(', ')})`;

export const emptyField = (): DataTexture => {
  const texture = new DataTexture(new Uint16Array(4), 1, 1, RGBAFormat, HalfFloatType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
};

/** three asks a uniform's value for a clone of itself: this one hands over itself. */
export function shared<T extends { clone(): unknown }>(value: T): T {
  value.clone = () => value;
  return value;
}

const each = <T extends { clone(): unknown }>(make: () => T): T[] => Array.from({ length: BULB_SHADOWS }, () => shared(make()));

export const BULB_SHADOW_SIZE = 256;

/** The shadow maps, as three would make them for a soft shadow, but made here: every material must know them from the start. */
const shadowTarget = (size: number): WebGLRenderTarget => {
  const depthTexture = new DepthTexture(size, size, FloatType);
  depthTexture.minFilter = depthTexture.magFilter = NearestFilter;
  return new WebGLRenderTarget(size, size, { format: RGFormat, type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, depthTexture });
};
export const bulbShadowTargets = Array.from({ length: BULB_SHADOWS }, () => shadowTarget(BULB_SHADOW_SIZE));
export const spotShadowTargets = Array.from({ length: SPOTS }, () => shadowTarget(SPOT_SHADOW_SIZE));

export const bulbLight = {
  /** x: how strong it is now, 0 to 1; 0 costs a material nothing but the question. y: how many cast shadows. z: seconds. w: how much of the light is lost with each metre it falls: none in the park, whose bulbs are all near the ground. */
  now: shared(new Vector4()),
  /** Where the picture lies: its low corner in x and z, then one over its size in x and z. */
  ground: shared(new Vector4(0, 0, 1, 1)),
  /** The picture. Lower half: colour, and in `w` how much of it is a spotlight's ({@link SPOT_COLOUR} times this). Upper half: where the light comes from times how much of it there is, and how much; in x and z from the picture's middle, as half a float is only good near nothing. */
  field: shared(emptyField()),
  /** The sources that cast shadows: where, and how much of their shadow shows. */
  near: each(() => new Vector4()),
  /** What each one's shadow leaves the most of, and one over its reach squared: below nothing for a lamp's. */
  nearColour: each(() => new Vector4()),
  shadowMatrix: each(() => new Matrix4()),
  shadowMap: bulbShadowTargets.map((target) => shared(target.texture)),
  /** The one flame that moves about, the hot air balloon's burner: where, and how strong; 0 costs a material only the question. */
  flame: shared(new Vector4()),
  /** Its colour, and one over how far it reaches in metres. */
  flameLook: shared(new Vector4(1, 0.56, 0.2, 1 / 15)),
  /** Each headlight beam: where it comes from, and how strong; 0 costs a material only the question. */
  beam: Array.from({ length: BEAMS }, () => shared(new Vector4())),
  /** Which way each points, and one over how far it reaches in metres. */
  beamWay: Array.from({ length: BEAMS }, () => shared(new Vector4(0, 0, 1, 1))),
  /** The statue's spotlights: where each is, and how strong. Only what is defined `STATUE_SPOTS` reads any of this. */
  spot: Array.from({ length: SPOTS }, () => shared(new Vector4())),
  /** Which way each points, and 1 while its shadow map holds somebody in its beam. */
  spotWay: Array.from({ length: SPOTS }, () => shared(new Vector4(0, 1, 0, 0))),
  spotMatrix: Array.from({ length: SPOTS }, () => shared(new Matrix4())),
  spotShadow: spotShadowTargets.map((target) => shared(target.texture)),
} as const;

/** GLSL and TypeScript both: how much of a source's light is left, `d2` being the ground distance squared. */
export const bulbFalloff = (d2: number): number => {
  const left = Math.max(0, 1 - d2 / (BULB_REACH * BULB_REACH));
  return left * left;
};

/**
 * How bright the pools are, how far other light gives way to them, and how much of their colour shows on anything.
 * All of it on the ground; far less on what stands up, or her face goes green under a green bulb.
 */
const STRENGTH = 'mix(1.2, 2.6, bulbFlat)';
/** How much of all other light a bulb's shadow takes with it: taking only the bulb's own, it hardly shows. */
const SHADE = 'mix(0.35, 0.75, bulbFlat)';
/** A lamp's takes a little more: there is no pool of coloured light for it to take. */
const LAMP_SHADE = 'mix(0.4, 0.82, bulbFlat)';
const ROOM = 'mix(0.25, 0.6, bulbFlat)';
const TINT = 'mix(0.12, 0.6, bulbFlat)';
/** How bright a spotlight's own share of the picture is: on whoever stands in it, and on the ground, which it only grazes. */
const SPILL = 'mix(9.0, 5.0, bulbFlat)';

/**
 * `shadowTook` is all the light that shadows have taken from a point, for {@link DARKER}.
 *
 * `bulbShade` is how deep in one source's shadow a point is, 0 to 1. It fades round the edge of what the
 * map sees, and before the end of it: a bulb hung low sees less ground than it lights, and a bush's shadow
 * ended on the map's straight side.
 */
const DECLARE = /* glsl */ `
#define SHADOW_TOOK
vec3 shadowTook = vec3(0.0);
#define BULB_SHADOWS ${BULB_SHADOWS}
#define BULB_BEAMS ${BEAMS}
#ifdef STANDARD
#define BULB_ALBEDO diffuseContribution
#else
#define BULB_ALBEDO diffuseColor
#endif
uniform vec4 bulbNow;
uniform vec4 bulbGround;
uniform highp sampler2D bulbField;
uniform vec4 bulbNear[BULB_SHADOWS];
uniform vec4 bulbNearColour[BULB_SHADOWS];
uniform mat4 bulbShadowMatrix[BULB_SHADOWS];
uniform highp sampler2D bulbShadowMap[BULB_SHADOWS];
uniform vec4 bulbFlame;
uniform vec4 bulbFlameLook;
uniform vec4 bulbBeam[BULB_BEAMS];
uniform vec4 bulbBeamWay[BULB_BEAMS];
float bulbShade(const in sampler2D map, const in mat4 to, const in vec4 source, const in float reach, const in vec3 at) {
  vec2 d = source.xz - at.xz;
  float left = max(0.0, 1.0 - dot(d, d) * abs(reach));
  if (left <= 0.0 || source.w <= 0.0) return 0.0;
  vec4 c = to * vec4(at, 1.0);
  if (c.w <= 0.0) return 0.0;
  c.xyz /= c.w;
  float seen = (1.0 - smoothstep(0.75, 1.0, length(c.xy * 2.0 - 1.0))) * (1.0 - smoothstep(${(BULB_SEES - 1.5).toFixed(1)}, ${BULB_SEES.toFixed(1)}, c.w));
  if (seen <= 0.0) return 0.0;
  vec2 depth = textureLod(map, c.xy, 0.0).rg;
  float behind = c.z - depth.x;
  if (behind <= 0.0) return 0.0;
  float spread = max(depth.y * depth.y, 1e-6);
  float open = clamp((spread / (spread + behind * behind) - 0.3) / 0.65, 0.0, 1.0);
  return smoothstep(0.0, 0.45, left) * seen * source.w * (1.0 - open);
}
#ifdef STATUE_SPOTS
uniform vec4 spotAt[STATUE_SPOTS];
uniform vec4 spotWay[STATUE_SPOTS];
uniform mat4 spotMatrix[STATUE_SPOTS];
uniform highp sampler2D spotShadow[STATUE_SPOTS];
float spotShade(const in sampler2D map, const in mat4 to, const in vec3 at) {
  vec4 c = to * vec4(at, 1.0);
  c.xy /= c.w;
  if (c.w <= 0.0 || c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0) return 0.0;
  vec2 depth = textureLod(map, c.xy, 0.0).rg;
  float before = 1.0 - depth.x;
  if (before < 4e-4) return 0.0;
  float spread = depth.y * depth.y;
  return smoothstep(0.3, 0.7, 1.0 - spread / (spread + before * before));
}
#endif
`;

/**
 * What it does, in order (the notes are here because a shader's own are shipped):
 * - The shadows. Each only takes light away, whatever else is shadowed: a bulb's takes the bulbs' own light and
 *   some of all other, a lamp's some of all other, and each leaves a little more of its own colour than of the rest.
 *   Everything else here is worked out as if there were none, and once more as if there were not the sun's either.
 * - A slow shimmer that differs from pool to pool, as the bulbs' own does. Not indoors, where the light comes from
 *   somewhere else at every step and it would lie in streaks; nor there the light's own colour on what it falls on.
 * - The lamps' warm light makes room, or pink and blue on it are only a paler sand.
 * - A little of the light's own colour whatever it falls on: true pink light on
 *   green grass is black, and grass is so dark a green that no light on it is bright.
 * - Nothing is left darker than it was, but by a shadow.
 * - A spotlight's share of the picture lights only what faces its lamp, never a back, and does not shimmer; the ground, which it
 *   grazes, it lights whole, as a headlight does.
 * - The balloon's flame, in the round and not from the picture, as it flies: on what faces it and no more, or the toon ramp lights backs too.
 * - The headlights, a cone each. What faces one at all is lit whole, as if square on: the toon ramp would leave
 *   the track and the ground it only grazes in the dark, and that is what a headlight is for.
 * - The statue's spotlights, for the statue's own materials and no others. A map holds only what is between the
 *   lamp and the statue, so whatever is in it at all is in the light's way: how much of it is not empty is the shade. A shadow
 *   takes some of all other light with it, or, with two lamps on the side she sees, it hardly shows.
 */
const LIGHT = /* glsl */ `
#if defined( RE_Direct )
if (bulbNow.x > 0.0) {
  vec3 bulbAt = cameraPosition + geometryPosition * mat3(viewMatrix);
  float bulbFlat = smoothstep(0.6, 0.95, (geometryNormal * mat3(viewMatrix)).y);
  vec3 bulbOthers = vec3(1.0);
  float bulbOwn = 1.0, bulbDark;
  if (bulbNow.y > 0.0) {
    vec3 bulbOff = bulbAt + (geometryNormal * mat3(viewMatrix)) * 0.06;
${Array.from({ length: BULB_SHADOWS }, (_, k) => `    bulbDark = bulbShade(bulbShadowMap[${k}], bulbShadowMatrix[${k}], bulbNear[${k}], bulbNearColour[${k}].w, bulbOff);
    bulbOthers *= 1.0 - (bulbNearColour[${k}].w < 0.0 ? ${LAMP_SHADE} : ${SHADE}) * bulbDark * bulbNow.x * (1.0 - 0.5 * bulbNearColour[${k}].rgb);
    if (bulbNearColour[${k}].w > 0.0) bulbOwn *= 1.0 - bulbDark;`).join('\n')}
  }
  vec3 bulbWas = reflectedLight.directDiffuse, bulbOpen = bulbWas + shadowTook, bulbPool = vec3(0.0);
  float bulbLeft = 1.0;
  vec2 bulbKeep = vec2(1.0);
  vec2 bulbSpot = (bulbAt.xz - bulbGround.xy) * bulbGround.zw;
  if (all(greaterThan(bulbSpot, vec2(0.0))) && all(lessThan(bulbSpot, vec2(1.0)))) {
    vec4 bulbFrom = textureLod(bulbField, vec2(bulbSpot.x, bulbSpot.y * 0.5 + 0.5), 0.0);
    if (bulbFrom.w > 0.004) {
      vec3 bulbWay = bulbFrom.xyz / bulbFrom.w + vec3(bulbGround.x + 0.5 / bulbGround.z, 0.0, bulbGround.y + 0.5 / bulbGround.w) - bulbAt;
      vec4 bulbSeen = textureLod(bulbField, vec2(bulbSpot.x, bulbSpot.y * 0.5), 0.0);
      vec3 bulbColour = bulbSeen.rgb;
      float bulbSpill = clamp(bulbSeen.w / bulbFrom.w, 0.0, 1.0);
      float bulbOut = 1.0 - step(0.001, bulbNow.w);
      float bulbWave = 0.86 + 0.14 * bulbOut * (1.0 - bulbSpill) * sin(bulbNow.z * 2.1 + dot(bulbFrom.xz / bulbFrom.w, vec2(1.3, 1.7)));
      bulbColour = max(bulbColour, vec3(0.0)) * bulbNow.x * bulbWave * (1.0 - smoothstep(4.5, 7.5, abs(bulbWay.y))) * clamp(1.0 - bulbNow.w * bulbWay.y, 0.0, 1.0);
      float bulbRoom = max(bulbColour.r, max(bulbColour.g, bulbColour.b));
      const vec3 bulbEye = vec3(0.3, 0.55, 0.15);
      bulbLeft = 1.0 - ${ROOM} * bulbRoom;
      vec3 bulbOn = material.BULB_ALBEDO;
      material.BULB_ALBEDO = mix(bulbOn, vec3(max(max(bulbOn.r, 0.62 * bulbFlat), max(bulbOn.g, bulbOn.b))), ${TINT} * bulbOut);
      directLight.color = bulbColour * ${STRENGTH};
      directLight.direction = normalize((viewMatrix * vec4(bulbWay, 0.0)).xyz);
      if (bulbSpill > 0.0) {
        directLight.color = bulbColour * mix(${STRENGTH}, ${SPILL} * smoothstep(-0.02, 0.1, dot(geometryNormal, directLight.direction)), bulbSpill);
        directLight.direction = normalize(mix(directLight.direction, geometryNormal, bulbSpill * bulbFlat));
      }
      reflectedLight.directDiffuse = vec3(0.0);
      RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      material.BULB_ALBEDO = bulbOn;
      bulbPool = reflectedLight.directDiffuse;
      vec2 bulbLum = vec2(dot(bulbWas, bulbEye), dot(bulbOpen, bulbEye));
      bulbKeep = clamp(bulbLum * (1.0 + 0.55 * bulbRoom * bulbFlat) / max(bulbLum * bulbLeft + dot(bulbPool, bulbEye), 1e-4), 1.0, 3.0);
    }
  }
  reflectedLight.directDiffuse = bulbKeep.x * (bulbWas * bulbLeft * bulbOthers + bulbPool * bulbOwn);
  shadowTook = bulbKeep.y * (bulbOpen * bulbLeft + bulbPool) - reflectedLight.directDiffuse;
}
if (bulbFlame.w > 0.0) {
  vec3 flameWay = bulbFlame.xyz - cameraPosition - geometryPosition * mat3(viewMatrix);
  float flameLeft = max(0.0, 1.0 - length(flameWay) * bulbFlameLook.w);
  if (flameLeft > 0.0) {
    directLight.direction = normalize((viewMatrix * vec4(flameWay, 0.0)).xyz);
    directLight.color = bulbFlameLook.rgb * bulbFlame.w * flameLeft * flameLeft * smoothstep(-0.35, 0.3, dot(geometryNormal, directLight.direction));
    RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  }
}
for (int i = 0; i < BULB_BEAMS; i ++) {
  if (bulbBeam[i].w > 0.0) {
    vec3 beamWay = bulbBeam[i].xyz - cameraPosition - geometryPosition * mat3(viewMatrix);
    float beamFar = length(beamWay);
    float beamLeft = max(0.0, 1.0 - beamFar * bulbBeamWay[i].w) * smoothstep(0.87, 0.97, -dot(beamWay, bulbBeamWay[i].xyz) / beamFar) * smoothstep(0.6, 2.0, beamFar);
    if (beamLeft > 0.0) {
      float beamOn = smoothstep(-0.02, 0.12, dot(geometryNormal, (viewMatrix * vec4(beamWay, 0.0)).xyz) / beamFar);
      directLight.direction = geometryNormal;
      directLight.color = vec3(1.0, 0.86, 0.56) * bulbBeam[i].w * beamLeft * beamOn;
      RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    }
  }
}
#ifdef STATUE_SPOTS
if (spotAt[0].w > 0.0) {
  vec3 spotOn = cameraPosition + geometryPosition * mat3(viewMatrix);
  vec3 spotTo, spotWas;
  float spotIn, spotDeep, spotDark = 0.0;
${Array.from({ length: SPOTS }, (_, k) => `  spotTo = normalize(spotAt[${k}].xyz - spotOn);
  spotIn = smoothstep(${SPOT_EDGE.toFixed(4)}, ${SPOT_FULL.toFixed(4)}, -dot(spotTo, spotWay[${k}].xyz));
  directLight.direction = (viewMatrix * vec4(spotTo, 0.0)).xyz;
  directLight.color = ${SPOT_RGB} * spotAt[${k}].w * spotIn;
  spotWas = reflectedLight.directDiffuse;
  RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  if (spotIn > 0.0 && spotWay[${k}].w > 0.0) {
    spotDeep = spotShade(spotShadow[${k}], spotMatrix[${k}], spotOn);
    spotWas = (reflectedLight.directDiffuse - spotWas) * spotDeep;
    reflectedLight.directDiffuse -= spotWas;
    shadowTook += spotWas;
    spotDark = max(spotDark, spotIn * spotDeep * min(1.0, spotAt[${k}].w) * smoothstep(0.0, 0.35, dot(geometryNormal, directLight.direction)));
  }`).join('\n')}
  spotWas = reflectedLight.directDiffuse * vec3(0.66, 0.7, 0.54) * spotDark;
  reflectedLight.directDiffuse -= spotWas;
  shadowTook += spotWas;
}
#endif
#endif
`;

/** The sun's shadow, for the park's own shading: the same light as three gives, and what it took counted. */
function countSunShadow(): void {
  const asks = 'directLight.color *= ( directLight.visible && receiveShadow ) ? ';
  const lit = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const chunk = ShaderChunk.lights_fragment_begin;
  const from = chunk.indexOf('NUM_DIR_LIGHTS > 0');
  const at = chunk.indexOf(asks, from), on = chunk.indexOf(lit, at);
  if (from < 0 || at < 0 || on < 0) throw new Error('bulbLightShader: three.js no longer shades the sun the same way');
  ShaderChunk.lights_fragment_begin =
    'float sunOpen = 1.0;\nvec3 sunWas;\n' +
    chunk.slice(0, at) +
    'sunOpen = ( directLight.visible && receiveShadow ) ? ' +
    chunk.slice(at + asks.length, on) +
    `#ifdef TOON
      sunWas = reflectedLight.directDiffuse;
      ${lit}
      sunWas = ( reflectedLight.directDiffuse - sunWas ) * ( 1.0 - sunOpen );
      reflectedLight.directDiffuse -= sunWas;
      shadowTook += sunWas;
    #else
      directLight.color *= sunOpen;
      ${lit}
    #endif
    sunOpen = 1.0;
` +
    chunk.slice(on + lit.length);
}

/**
 * **No shadow leaves a point brighter than it is without one, in any colour.** Taking light away is not enough: the
 * tone mapping first takes off what red, green and blue have in common, so a shadow that takes the blue of the
 * moonlight from warm ground leaves more red on the screen, not less. So once the lamps are lit, and shadows of many
 * lights cross, a point is what it would be on the screen unshadowed, times the share of its light that is left. By day
 * there is only the sun's: it is as it always was, but never more than unshadowed.
 */
const DARKER = /* glsl */ `
#if defined( TONE_MAPPING ) && defined( SHADOW_TOOK )
  vec3 shadowLeft = gl_FragColor.rgb, shadowNone = toneMapping( gl_FragColor.rgb + shadowTook );
  gl_FragColor.rgb = mix( min( toneMapping( shadowLeft ), shadowNone ), shadowNone * shadowLeft / max( shadowLeft + shadowTook, vec3( 1e-5 ) ), min( 1.0, bulbNow.x * 10.0 ) );
#elif defined( TONE_MAPPING )
  gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
#endif
`;

/** Once, before anything is drawn. */
export function teachBulbLight(): void {
  if (ShaderChunk.lights_pars_begin.includes('bulbNow')) return;
  countSunShadow();
  ShaderChunk.tonemapping_fragment = DARKER;
  ShaderChunk.lights_pars_begin += DECLARE;
  ShaderChunk.lights_fragment_end = LIGHT + ShaderChunk.lights_fragment_end;
  for (const name of ['toon', 'physical', 'standard', 'lambert', 'phong'] as const) {
    Object.assign(ShaderLib[name]!.uniforms, {
      bulbNow: { value: bulbLight.now },
      bulbGround: { value: bulbLight.ground },
      bulbField: { value: bulbLight.field },
      bulbNear: { value: bulbLight.near },
      bulbNearColour: { value: bulbLight.nearColour },
      bulbShadowMatrix: { value: bulbLight.shadowMatrix },
      bulbShadowMap: { value: bulbLight.shadowMap },
      bulbFlame: { value: bulbLight.flame },
      bulbFlameLook: { value: bulbLight.flameLook },
      spotAt: { value: bulbLight.spot },
      spotWay: { value: bulbLight.spotWay },
      spotMatrix: { value: bulbLight.spotMatrix },
      spotShadow: { value: bulbLight.spotShadow },
      bulbBeam: { value: bulbLight.beam },
      bulbBeamWay: { value: bulbLight.beamWay },
    });
  }
}
