import { HalfFloatType, LinearFilter, Matrix4, RGFormat, ShaderChunk, ShaderLib, Vector4, WebGLRenderTarget } from 'three';

/**
 * **The dark hall in the castle, lit by spotlights only** (Jim, 30 December
 * 2026: *"The castle tunnel should be darker inside with selective lighting, ie
 * spotlights only"*): the shader's half. `castleShow/SpotLights.ts` fills it.
 *
 * It is worked out in every lit material, for the points that are inside the
 * hall: so she, her pets, the cars and the track go through dark and light as
 * the things on show do. No light of three's and no shadow map; and it is in
 * every material from the first, so nothing is compiled as she goes in. While
 * the hall is not in the picture it costs a material one question.
 *
 * In there the park's own light does not count, so it is the same by day, by
 * night and in rain: a point is its own colour times a little cool dark and
 * whatever spotlights reach it. Near an open door the park's light comes in, as
 * far as the door is open, and at the walls' outer face it is all there is: so
 * nothing jumps as she goes in or out.
 */

/** The most spotlights in one picture. */
export const HALL_SPOTS = 18;
/** The most of them whose light somebody's shadow falls in. */
export const HALL_CASTS = 2;

/** three asks a uniform's value for a clone of itself: this one hands over itself. */
function shared<T extends { clone(): unknown }>(value: T): T {
  value.clone = () => value;
  return value;
}
const four = (): Vector4 => shared(new Vector4());

/** How wide one knight's half of {@link hallShade} is. */
const SHADE_SIZE = 256;
/** Who stands in the light, as his lamp sees him: made here, as every material must know it from the start. */
export const hallShade = new WebGLRenderTarget(SHADE_SIZE * HALL_CASTS, SHADE_SIZE, { format: RGFormat, type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });

/** All in the hall's own frame, metres: x along it, y up from the castle's floor. */
export const hallLight = {
  /** x: 1 while the hall is in the picture. y, z: how far open the doors at its low and its high x end are, 0 to 1. w: how many spotlights. */
  now: four(),
  /** From the world. */
  to: shared(new Matrix4()),
  /** x, y: half its length and half its width, to just inside the walls' outer face and just past their inner one. z: how thick the end walls are. w: its top. */
  size: four(),
  /** x, y: the trench's middle line, z = x + y * along + doors.w * along * along. z: half its width. w: one over twice the planet's radius. */
  trench: four(),
  /** How low the hall goes in the trench, and beside it; then how high the doorways' middle is, and half their width. */
  low: four(),
  /** The middle of the doorway at the low end, and at the high one; then half their height; and the trench's bend. */
  doors: four(),
  /** Where each lamp is, and how bright. */
  spot: Array.from({ length: HALL_SPOTS }, four),
  /** Which way it points, and the cosine of half its spread. */
  way: Array.from({ length: HALL_SPOTS }, four),
  /** x, y: which spotlights have somebody standing in them: under 0 for none. z: how high the stage is that they shine on, and not past its edge into the trench. */
  cast: shared(new Vector4(-1, -1, 0, 0)),
  /** To what each of those sees: across and up it, 1 at its edge for each metre away; and how far away. */
  castTo: Array.from({ length: HALL_CASTS }, () => shared(new Matrix4())),
  /** The picture of who stands in them, side by side: how much of him is there, and that times how far from the lamp (`castleShow/KnightShadows.ts`). */
  shade: [shared(hallShade.texture)],
} as const;

/** What is left where no lamp reaches: enough to make her and the cars out by. */
const DARK = 'vec3(0.026, 0.03, 0.068)';
const LAMP = 'vec3(1.0, 0.9, 0.72)';
/** Metres in from an open door the daylight goes. */
const DAYLIGHT = '3.5';

const DECLARE = /* glsl */ `
uniform vec4 hallNow;
uniform mat4 hallTo;
uniform vec4 hallSize;
uniform vec4 hallTrench;
uniform vec4 hallLow;
uniform vec4 hallDoors;
uniform vec4 hallSpot[${HALL_SPOTS}];
uniform vec4 hallWay[${HALL_SPOTS}];
uniform vec4 hallCast;
uniform mat4 hallCastTo[${HALL_CASTS}];
uniform highp sampler2D hallShade[1];
float hallShadow(const in mat4 to, const in float nth, const in vec3 at) {
  vec3 c = (to * vec4(at, 1.0)).xyz;
  vec2 on = c.xy / c.z * 0.5 + 0.5;
  if (c.z <= 0.0 || on.x < 0.02 || on.x > 0.98 || on.y < 0.02 || on.y > 0.98) return 0.0;
  on.x = (on.x + nth) * ${(1 / HALL_CASTS).toFixed(3)};
  const vec2 off = vec2(${(1 / HALL_CASTS).toFixed(3)}, 1.0) * 0.006;
  vec2 seen = textureLod(hallShade[0], on, 0.0).rg + textureLod(hallShade[0], on + off, 0.0).rg + textureLod(hallShade[0], on - off, 0.0).rg
    + textureLod(hallShade[0], on + vec2(off.x, -off.y), 0.0).rg + textureLod(hallShade[0], on - vec2(off.x, -off.y), 0.0).rg;
  if (seen.x < 0.5) return 0.0;
  return smoothstep(1.3, 3.7, seen.x) * smoothstep(0.1, 0.25, c.z - seen.y / seen.x);
}
`;

/**
 * - What is in a doorway just past the wall's outer face, and does not face
 *   outwards, is the doorway's own side or its door's inner face: it is the hall's while the doors are shut.
 * - A lamp's light has a bright round middle and a soft skirt, and falls whole on
 *   what faces it at all, as the cartoon shading elsewhere does.
 * - A knight's shadow takes nearly all of his own lamp's light, and nothing of any other.
 */
const LIGHT = /* glsl */ `
#if defined( RE_Direct )
if (hallNow.x > 0.0) {
  vec3 hallAt = (hallTo * vec4(cameraPosition + geometryPosition * mat3(viewMatrix), 1.0)).xyz;
  vec3 hallFacing = mat3(hallTo) * (geometryNormal * mat3(viewMatrix));
  float hallUp = hallAt.y + dot(hallAt.xz, hallAt.xz) * hallTrench.w;
  // The walls lean out from one another as they go up from a round planet: where it stands on the castle's plan.
  vec2 hallPlan = hallAt.xz / (1.0 + 2.0 * hallTrench.w * hallUp);
  float hallEnd = hallAt.x < 0.0 ? -1.0 : 1.0;
  float hallDeep = hallSize.x - abs(hallPlan.x);
  vec3 hallDoor = vec3(hallEnd * (hallSize.x + 0.6), hallLow.z, hallAt.x < 0.0 ? hallDoors.x : hallDoors.y) - hallAt;
  bool hallLeaf = hallEnd * hallFacing.x < 0.3 && hallDeep > -0.65 && abs(hallDoor.z) < hallLow.w && abs(hallLow.z - hallUp) < hallDoors.z;
  float hallFloor = abs(hallPlan.y - hallTrench.x - hallPlan.x * (hallTrench.y + hallPlan.x * hallDoors.w)) < hallTrench.z ? hallLow.x : hallLow.y;
  if ((hallDeep > 0.0 || hallLeaf) && abs(hallPlan.y) < hallSize.y && hallUp > hallFloor && hallUp < hallSize.w) {
    float hallFar = length(hallDoor);
    float hallDay = smoothstep(${DAYLIGHT}, 0.8, hallFar) * smoothstep(0.3, 0.75, abs(hallDoor.x) / hallFar) * (0.4 + 0.6 * smoothstep(-0.2, 0.5, dot(hallFacing, hallDoor) / hallFar));
    hallDay = max(hallDay, 1.0 - smoothstep(0.0, hallSize.z, hallDeep)) * (hallAt.x < 0.0 ? hallNow.y : hallNow.z);
    hallDay = max(hallDay, smoothstep(0.42, 0.65, -hallDeep));
    vec3 hallLit = ${DARK} * (0.8 + 0.2 * hallFacing.y);
    for (int i = 0; i < ${HALL_SPOTS}; i ++) {
      if (i >= int(hallNow.w)) break;
      vec3 hallRay = hallSpot[i].xyz - hallAt;
      float hallGone = length(hallRay);
      float hallMid = -dot(hallRay, hallWay[i].xyz) / hallGone;
      float hallEdge = hallWay[i].w;
      if (hallMid > hallEdge - 0.14) {
        float hallPool = 0.08 * smoothstep(hallEdge - 0.14, hallEdge + 0.02, hallMid) + 0.92 * smoothstep(hallEdge, hallEdge + 0.012, hallMid);
        if (i == int(hallCast.x) || i == int(hallCast.y)) hallPool *= smoothstep(hallCast.z - 0.5, hallCast.z - 0.1, hallUp);
        if (i == int(hallCast.x)) hallPool *= 1.0 - 0.94 * hallShadow(hallCastTo[0], 0.0, hallAt);
        else if (i == int(hallCast.y)) hallPool *= 1.0 - 0.94 * hallShadow(hallCastTo[1], 1.0, hallAt);
        hallLit += ${LAMP} * hallSpot[i].w * hallPool * smoothstep(-0.05, 0.3, dot(hallFacing, hallRay) / hallGone) * smoothstep(8.0, 4.0, hallGone);
      }
    }
    vec3 hallOwn = material.BULB_ALBEDO;
#ifdef TOON_GLOW
    hallOwn += totalEmissiveRadiance;
#endif
    reflectedLight.directDiffuse = mix(hallOwn * hallLit, reflectedLight.directDiffuse, hallDay);
    reflectedLight.directSpecular *= hallDay;
    reflectedLight.indirectDiffuse *= hallDay;
    reflectedLight.indirectSpecular *= hallDay;
    totalEmissiveRadiance *= hallDay;
    shadowTook *= hallDay;
  }
}
#endif
`;

/** Once, before anything is drawn, after `teachBulbLight`, whose words it uses. */
export function teachHallLight(): void {
  if (ShaderChunk.lights_pars_begin.includes('hallNow')) return;
  ShaderChunk.lights_pars_begin += DECLARE;
  ShaderChunk.lights_fragment_end += LIGHT;
  for (const name of ['toon', 'physical', 'standard', 'lambert', 'phong'] as const) {
    Object.assign(ShaderLib[name]!.uniforms, {
      hallNow: { value: hallLight.now },
      hallTo: { value: hallLight.to },
      hallSize: { value: hallLight.size },
      hallTrench: { value: hallLight.trench },
      hallLow: { value: hallLight.low },
      hallDoors: { value: hallLight.doors },
      hallSpot: { value: hallLight.spot },
      hallWay: { value: hallLight.way },
      hallCast: { value: hallLight.cast },
      hallCastTo: { value: hallLight.castTo },
      hallShade: { value: hallLight.shade },
    });
  }
}
