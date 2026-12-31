import { Color, ShaderChunk, ShaderLib, Vector4 } from 'three';
import { emptyField, shared, teachBulbLight } from './bulbLightShader';
import { teachHallLight } from './hallLightShader';
import { teachPhoneLight } from './phoneLightShader';
import { PALETTE } from './palette';

/**
 * **All the light on a toon thing, snapped once** (Jim, 31 December 2026: *"shadow and lighting should snap to the same
 * palette colours as everything else, including our shader textures"*). An experiment: `?ground=blended` is the game without it.
 *
 * three snaps how a surface faces a light, and then multiplies by the shadow and adds the sky, both smooth, so what is on
 * the screen is no colour of the ramp's. Here it is one number, 0 to 1, looked up in the material's ramp: how the surface
 * faces the sun, the moon and the sky together, and no more than {@link IN_SHADOW} of it in a cast shadow.
 *
 * **Only what is seen to move may move a step.** Whatever feeds a snap must be steady, or a whole surface jumps at once
 * where smooth light only breathed. So:
 * - How strong a shadow is (dusk, clouds) is not how deep it is: a shadow is always the same steps down, and their colour
 *   comes and goes between the unshadowed one and its own. How bright all the steps are follows the hour the same way.
 * - What faces up is always on the top step ({@link LOWEST_SUN}), or every roof and lawn would drop one together.
 * - A flat wall takes about a second to go from a step to the next ({@link MELTS}).
 * - The lamps that stand still are one picture of the park (`world/BulbLight.ts`), the same wherever she is, without the
 *   shimmer: twinkling is for the bulbs themselves. The fairy lights flick on at dusk; the street lamps, in a picture of
 *   their own, come on over some seconds, each pool growing from its lamp ({@link LAMP_COMES}).
 *
 * **Lamps lift the night by a step or two and never more**, however many shine on one place: {@link LAMP_STEP}, tinted by
 * the lamp's colour. A light that moves (a flame, a headlight, a train's) counts as one of them.
 *
 * A material can have colours of its own in place of its ramp's shares of one: it defines `OWN_TONES`, and a function
 * `vec3 ownTone(float light, float shadow)`: how much more light falls on it than on flat open ground, and how deep in
 * shadow it is, 0 to 1.
 */
const asked = new URLSearchParams(typeof location === 'undefined' ? '' : (location.search ?? ''));
export const oneLook = asked.get('ground') !== 'blended';

/** As high as the sun is taken to be at the lowest, as the sine: above half, so that what faces up is on the top step. */
const LOWEST_SUN = 0.56;
/** What the sky counts for beside the sun, as a share of its light. */
const SKY_COUNTS = 0.25;
/** The most light there is in a cast shadow, 0 to 1. */
const IN_SHADOW = 0.37;
/**
 * Shade keeps a thing's own hue: skin goes rosier, cream to tan, grey to a cool grey. All of the light made dimmer is still
 * the sun's yellow and the grass's green, and a face in it was olive. So the darkest step ({@link DARKEST} of the light) has
 * its colour as much stronger as {@link RICHER} says, in light that is mostly {@link SHADE_HUE}.
 */
const DARKEST = 0.42;
const RICHER = 0.45;
const PLAINER = 0.85;
const SHADE_HUE = 'vec3(1.05, 0.97, 1.1)';
const BOUNCE_HUE = 'vec3(1.03, 0.995, 0.94)';
/** How much of a step a flat thing is between two of them. */
const MELTS = 0.02;
/** One step of lamplight on a white thing, and how many steps there are: about as much as the night has itself. */
const LAMP_STEP = 0.115;
const LAMP_LIFTS = 2;
/**
 * The first step of lamplight is one colour wherever it falls, a street lamp's, so that pools that meet are one pool. The
 * second, close under the bulbs, leans {@link TINT_LEANS} of the way to the colour of whichever is nearest.
 */
const TINTS = [PALETTE.fairyWarm, PALETTE.fairyPink, PALETTE.fairyMint, PALETTE.fairyBlue].map((hex) => new Color(hex));
const TINT_LEANS = 0.6;
/** How bright they all are, as a share of white. */
const TINT_BRIGHT = 0.8;
/** How much of its colour lamplight has whatever it falls on: true pink light on green grass is grey. */
const LAMP_OWN = 0.2;
/** A colour of lamplight as GLSL: as bright as all the rest, or `times` as it is. */
const lamplight = ({ r, g, b }: Color, times = TINT_BRIGHT / (0.2126 * r + 0.7152 * g + 0.0722 * b)): string => `vec3(${[r, g, b].map((part) => (part * times).toFixed(3)).join(', ')})`;
/** A street lamp's own colour. */
const LAMP_COLOUR = `vec3(${new Color(PALETTE.fairyWarm).toArray().map((part) => part.toFixed(3)).join(', ')})`;
/** How much light of a moving lamp counts for half of one that stands close by. */
const MOVING_HALF = 0.1;
/** Steps indoors, where the lamps are the light there is, to one of a white thing's whole brightness on the screen. */
const ROOM_STEPS = 5;

/** The street lamps' picture, over the same ground as `bulbLight.field`: where each place's light comes from times how much of it there is, and how much. x of `now`: how far they have come on, 0 to 1; y: how many {@link figureShadows}. */
export const streetLamps = { field: shared(emptyField()), now: shared(new Vector4()) } as const;
/** Seconds the street lamps take to come on, or go out: all of them, and one. */
export const LAMPS_TAKE = 6;
const ONE_TAKES = 4;
/** GLSL: how far on the lamp at `place` is, on the ground: each a little before or after the next. */
export const LAMP_COMES = /* glsl */ `
float lampComes(float all, vec2 place) {
  float late = 0.5 + 0.5 * sin(dot(place, vec2(0.37, 0.53)));
  return smoothstep(0.0, 1.0, (all * ${LAMPS_TAKE.toFixed(1)} - late * ${(LAMPS_TAKE - ONE_TAKES).toFixed(1)}) / ${ONE_TAKES.toFixed(1)});
}`;

/** How far a street lamp's light reaches over the ground, metres. */
export const LAMP_POOL = 8;
/** As many shadows of children and pets in lamplight as the ground draws: one for each lamp that has each of them in its pool. */
export const FIGURE_SHADOWS = 16;
const places = (): Vector4[] => Array.from({ length: FIGURE_SHADOWS }, () => shared(new Vector4()));
/** Set by `world/lampShadows.ts`: feet, and size beside a child's; and the lamp. How many is y of {@link streetLamps}'s `now`. */
export const figureShadows = { at: places(), lamp: places() } as const;
/**
 * GLSL: how much of the `power` of the street lamps at `at` on the ground gets past whoever stands in the way. The way
 * from each lamp to here goes by a figure at some height: is that within its outline, a body with a big round head?
 */
const FIGURES = /* glsl */ `
#ifdef LAMP_FIGURES
uniform vec4 figureAt[${FIGURE_SHADOWS}];
uniform vec4 figureLamp[${FIGURE_SHADOWS}];
float pastFigures(float power, vec3 at, float open) {
  for (int i = 0; i < int(lampNow.y); i++) {
    vec3 lamp = figureLamp[i].xyz, feet = figureAt[i].xyz;
    vec2 to = at.xz - lamp.xz, way = feet.xz - lamp.xz;
    float far = max(length(to), 1e-3), by = dot(way, to) / far, size = figureAt[i].w;
    float light = 1.0 - far / ${LAMP_POOL.toFixed(1)};
    if (light <= 0.0 || by <= 0.0) continue;
    float high = (mix(lamp.y, at.y, min(by / far, 1.0)) - feet.y) / size, off = abs(way.x * to.y - way.y * to.x) / far / size;
    // In front of the feet there is only as much of it as they are wide.
    float past = max(0.0, by - far) / size;
    float inside = max(0.62 - length(vec2(off, high - 1.45)), min(0.4 - length(vec2(off, past)), 1.5 - high)) - ${(0.12).toFixed(2)} * open;
    if (high > -0.3 && inside > 0.0) power -= light * light;
  }
  return max(power, 0.0);
}
#endif`;

const PARS = /* glsl */ `
#define ONE_LIGHT
uniform highp sampler2D lampField;
uniform vec4 lampNow;
${LAMP_COMES}
${FIGURES}
#ifdef EDGES
#define leant(to) dot(edgeLean, to)
#define EDGE_DEEP (1.0 - edgeHeight)
#define EDGE_MELTS 0.004
#else
#define leant(to) 0.0
#define EDGE_DEEP 0.0
#define EDGE_MELTS ${MELTS.toFixed(3)}
#define shifted(value) (value)
#define ragged(value) (value)
#endif
#if defined( EDGES_ON_SIDES ) || ! defined( EDGES )
// A crown is so round that its lamps' light, moved by its slope as far as a leaf, is somewhere else altogether: it came out as speckle.
#define lampShifted(value) (value)
#else
#define lampShifted(value) shifted(value)
#endif
float oneFacing = 0.0, oneFlat = 0.0, oneWhole = 0.0;
/** How deep in the sun's or the moon's shadow, and how strong that is at this hour. And whether a room's own light is all there is. */
float oneShadow = 0.0, oneStrong = 0.0, oneRoom = 0.0;
vec3 oneColour = vec3(0.0), oneBase = vec3(0.0);
const vec3 oneEye = vec3(0.2126, 0.7152, 0.0722);
/** A shadow's soft edge made narrow, and the faint speckle on what the sun only grazes made none. \`?shade=off\` has no shadows: the colours left must be the same. */
float oneShade(float open) { return ${asked.get('shade') === 'off' ? '1.0' : 'smoothstep(0.12, 0.72, open)'}; }
/** Takes a far-off light into account. */
void oneLight(const in IncidentLight light, const in vec3 normal) {
  vec3 up = viewMatrix[1].xyz;
  float high = dot(light.direction, up), raised = max(high, ${LOWEST_SUN.toFixed(2)});
  vec3 along = light.direction - up * high;
  vec3 to = along * sqrt((1.0 - raised * raised) / max(dot(along, along), 1e-4)) + up * raised;
  float counts = dot(light.color, oneEye);
  oneFacing += counts * ((ragged(dot(normal, to)) + leant(to)) * 0.5 + 0.5);
  oneFlat += counts * (raised * 0.5 + 0.5);
  oneWhole += counts;
  oneColour += light.color;
}
/** The same for the sky, whose light is that of the ground below and, the more so the more a surface faces up, its own. */
vec3 oneSky(const in HemisphereLight sky, const in vec3 normal) {
  vec3 own = max(sky.skyColor - sky.groundColor, vec3(0.0));
  float counts = ${SKY_COUNTS.toFixed(2)} * dot(own, oneEye);
  oneFacing += counts * (ragged(dot(normal, sky.direction)) * 0.5 + 0.5);
  oneFlat += counts;
  oneWhole += counts;
  oneColour += own;
  return min(sky.skyColor, sky.groundColor);
}
/** Whole steps, but for the pixel an edge runs through, which has some of both. */
vec3 oneSteps(vec3 at) {
  vec3 edge = floor(at) + 0.5;
  return edge - 0.5 + clamp((at - edge) / clamp(fwidth(at), vec3(${MELTS.toFixed(3)}), vec3(1.0)) + 0.5, 0.0, 1.0);
}
/** The ramp at \`light\`. */
float oneStep(float light) {
#ifdef USE_GRADIENTMAP
  int last = textureSize(gradientMap, 0).x - 1;
  float at = light * float(last + 1), edge = floor(at + 0.5);
  int over = int(edge);
  return mix(texelFetch(gradientMap, ivec2(clamp(over - 1, 0, last), 0), 0).r, texelFetch(gradientMap, ivec2(clamp(over, 0, last), 0), 0).r,
    clamp((at - edge) / clamp(fwidth(at), ${MELTS.toFixed(3)}, 1.0) + 0.5, 0.0, 1.0));
#else
  return light < 0.7 ? 0.7 : 1.0;
#endif
}
#ifdef OWN_TONES
vec3 ownTone(float light, float shadow);
#endif
`;

/** In the sun's loop, once \`sunOpen\` holds how much of this light gets here. */
const GATHER = /* glsl */ `oneLight( directLight, geometryNormal );
#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
      if (directionalLightShadow.shadowIntensity > 0.0 && receiveShadow) {
        oneStrong = directionalLightShadow.shadowIntensity;
        oneShadow = 1.0 - oneShade( clamp( 1.0 - ( 1.0 - sunOpen ) / oneStrong, 0.0, 1.0 ) );
      }
#endif`;

/** Once every far-off light and the sky are in. */
const SNAP = /* glsl */ `
#ifdef TOON
{
  float whole = max(oneWhole, 1e-5);
#ifdef OWN_TONES
  float light = (oneFacing - oneFlat) / whole;
  vec3 open = ownTone(light, 0.0), now = oneStrong > 0.0 ? mix(open, ownTone(light, oneShadow), oneStrong) : open;
  material.diffuseColor = now;
  oneBase = RECIPROCAL_PI * (oneColour + irradiance);
#else
  float light = oneFacing / whole, open = oneStep(light);
  float now = oneStrong > 0.0 ? mix(open, oneStep(min(light, mix(1.0, ${IN_SHADOW.toFixed(2)}, oneShadow))), oneStrong) : open;
  // The darker a step, the more it is of the surface's own colour, and the less of the light's.
  // What the grass throws up is light, but not green: it is on every step, and pale skin and white looked ill.
  vec3 lights = oneColour * now + mix(irradiance, dot(irradiance, oneEye) * ${BOUNCE_HUE}, ${PLAINER.toFixed(2)});
  float deep = (1.0 - now) / ${(1 - DARKEST).toFixed(2)}, most = max(material.diffuseColor.r, max(material.diffuseColor.g, material.diffuseColor.b));
  material.diffuseColor *= pow(max(material.diffuseColor / max(most, 1e-4), vec3(0.02)), vec3(${RICHER.toFixed(2)} * deep));
  lights = mix(lights, dot(lights, oneEye) * ${SHADE_HUE}, ${PLAINER.toFixed(2)} * min(1.0, deep * 1.6));
  oneBase = RECIPROCAL_PI * lights;
#endif
  vec3 all = RECIPROCAL_PI * oneColour;
#ifdef OWN_TONES
  reflectedLight.directDiffuse += all * now;
  shadowTook += all * max(vec3(0.0), open - now);
#else
  reflectedLight.directDiffuse += (oneBase - RECIPROCAL_PI * irradiance) * material.diffuseColor;
  shadowTook += all * material.diffuseColor * max(0.0, open - now);
#endif
}
#endif
`;

/**
 * The lamps. Outdoors, `lamp` is how near the closest is that stands still, 0 to 1, and its colour times that, from the
 * pictures; with whatever a moving one gives, it is a step or two more than the night ({@link TINTS}). On grass, snow
 * and stone it has their edges. Indoors what lamps add, or a dark hall takes away, goes in steps of red, green and blue.
 */
const LAMPS = /* glsl */ `
#ifdef TOON
{
  vec3 own = max(material.diffuseColor, vec3(0.01));
  vec3 more = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / own - oneBase;
  if (bulbNow.w > 0.0 || oneRoom > 0.0) {
    vec3 was = pow(oneBase, vec3(0.4545));
    more = pow(max(more + oneBase, vec3(0.0)), vec3(0.4545)) - was;
    if (max(abs(more.r), max(abs(more.g), abs(more.b))) > 0.004)
      reflectedLight.directDiffuse = own * pow(max(was + oneSteps(more * ${ROOM_STEPS.toFixed(1)}) / ${ROOM_STEPS.toFixed(1)}, vec3(0.0)), vec3(2.2)) - reflectedLight.indirectDiffuse;
  } else {
    vec4 lamp = vec4(0.0);
    vec3 at = cameraPosition + geometryPosition * mat3(viewMatrix), onEdge = lampShifted(at);
    if (bulbNow.x + lampNow.x > 0.0) {
      vec2 spot = clamp((at.xz - bulbGround.xy) * bulbGround.zw, 0.0, 1.0);
      vec4 from = textureLod(bulbField, vec2(spot.x, spot.y * 0.5 + 0.5), 0.0);
      if (from.w > 0.004) {
        vec3 way = from.xyz / from.w + vec3(bulbGround.x + 0.5 / bulbGround.z, 0.0, bulbGround.y + 0.5 / bulbGround.w) - at;
        float falls = bulbNow.x * (1.0 - smoothstep(4.5, 7.5, abs(way.y))) * smoothstep(-0.35, 0.1, dot(geometryNormal * mat3(viewMatrix), normalize(way)));
        lamp = vec4(max(textureLod(bulbField, vec2(spot.x, spot.y * 0.5), 0.0).rgb, vec3(0.0)), min(from.w, 1.0)) * falls;
      }
      from = textureLod(lampField, spot, 0.0);
      if (lampNow.x > 0.0 && from.w > 0.004) {
        vec3 way = from.xyz / from.w + vec3(bulbGround.x + 0.5 / bulbGround.z, 0.0, bulbGround.y + 0.5 / bulbGround.w) - at;
        float falls = lampComes(lampNow.x, way.xz + at.xz) * (1.0 - smoothstep(4.5, 7.5, abs(way.y))) * smoothstep(-0.35, 0.1, dot(geometryNormal * mat3(viewMatrix), normalize(way)));
        float gets = from.w;
#ifdef LAMP_FIGURES
        if (lampNow.y > 0.0) gets = sqrt(pastFigures(gets * gets, onEdge, 1.0 - EDGE_DEEP));
#endif
        lamp = vec4(lamp.rgb + ${LAMP_COLOUR} * gets * falls, lamp.w + gets * falls);
      }
    }
    more = max(more, vec3(0.0));
    float moving = dot(more, oneEye);
    moving = moving < 0.004 ? 0.0 : moving / (moving + ${MOVING_HALF.toFixed(2)});
    // All of them together, and then the steps: pools that meet are one pool.
    float lift = lamp.w + moving;
    vec3 hue = lampShifted(lamp.rgb + more * moving / max(max(more.r, max(more.g, more.b)), 1e-4));
    hue /= max(length(hue), 1e-4);
    const vec3 plain = ${lamplight(TINTS[0]!)};
    // Whichever of the colours it is most like: one flat one, with a pixel of both where two meet.
    vec3 tint = vec3(0.0), next = vec3(0.0);
    float like = -1.0, nextLike = -1.0, alike;
${TINTS.map((c) => `    alike = dot(hue, ${lamplight(c, 1 / Math.hypot(c.r, c.g, c.b))});
    if (alike > like) { next = tint; nextLike = like; tint = ${lamplight(c)}; like = alike; } else if (alike > nextLike) { next = ${lamplight(c)}; nextLike = alike; }`).join('\n')}
    tint = mix(next, tint, clamp(0.5 + (like - nextLike) / max(fwidth(like - nextLike), 1e-4), 0.0, 1.0));
    // An edge is a pixel of the pool's own slope wide: measured after the blades have moved it, they would all be blurred away.
    float wide = clamp(fwidth(lift) * ${LAMP_LIFTS.toFixed(1)}, EDGE_MELTS, 1.0);
    lift = lampShifted(lift) * ${LAMP_LIFTS.toFixed(1)} + 0.5 - 0.4 * EDGE_DEEP;
    float edge = floor(lift) + 0.5;
    lift = clamp(edge - 0.5 + clamp((lift - edge) / wide + 0.5, 0.0, 1.0), 0.0, ${LAMP_LIFTS.toFixed(1)});
    reflectedLight.directDiffuse = own * oneBase + ${LAMP_STEP.toFixed(3)} * (min(lift, 1.0) * plain + max(lift - 1.0, 0.0) * mix(plain, tint, ${TINT_LEANS.toFixed(2)})) * mix(own, vec3(max(own.r, max(own.g, own.b))), ${LAMP_OWN.toFixed(2)}) - reflectedLight.indirectDiffuse;
  }
}
#endif
`;

/** `asks` a pattern where the words are our own: the build takes their spaces out. */
function swap(chunk: string, asks: string | RegExp, gives: string): string {
  if (typeof asks === 'string' ? !chunk.includes(asks) : !asks.test(chunk)) throw new Error(`oneLight: the shaders no longer say ${String(asks).slice(0, 60)}`);
  return chunk.replace(asks, () => gives);
}

/** After `teachBulbLight` and the other lamps, whose words it changes. */
function teachOneLight(): void {
  if (!oneLook || ShaderChunk.lights_toon_pars_fragment.includes('oneFacing')) return;
  ShaderChunk.lights_toon_pars_fragment += PARS;
  let chunk = ShaderChunk.lights_fragment_begin;
  const from = chunk.indexOf('sunWas = reflectedLight.directDiffuse;'), last = 'shadowTook += sunWas;', to = chunk.indexOf(last, from);
  if (from < 0 || to < 0) throw new Error('oneLight: bulbLightShader no longer counts the sun’s shadow the same way');
  chunk = chunk.slice(0, from) + GATHER + chunk.slice(to + last.length);
  const sky = 'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );';
  chunk = swap(chunk, sky, `#ifdef TOON\n irradiance += oneSky( hemisphereLights[ i ], geometryNormal );\n#else\n ${sky}\n#endif`);
  ShaderChunk.lights_fragment_begin = swap(chunk, '#ifdef USE_LIGHT_PROBES_GRID', `${SNAP}\n#ifdef USE_LIGHT_PROBES_GRID`);
  // The picture of the lamps is read below, once, for the park; `bulbLightShader`'s own way with it is left for a room's.
  ShaderChunk.lights_fragment_end = swap(ShaderChunk.lights_fragment_end, /if\s*\(\s*bulbNow\.x\s*>\s*0\.0\s*\)\s*\{/, '#ifdef TOON\nif (bulbNow.x > 0.0 && bulbNow.w > 0.0) {\n#else\nif (bulbNow.x > 0.0) {\n#endif');
  ShaderChunk.lights_fragment_end = swap(ShaderChunk.lights_fragment_end, /shadowTook\s*\*=\s*hallDay;/, 'shadowTook *= hallDay;\n#ifdef ONE_LIGHT\noneRoom = 1.0;\n#endif');
  ShaderChunk.aomap_fragment += LAMPS;
  Object.assign(ShaderLib.toon!.uniforms, { lampField: { value: streetLamps.field }, lampNow: { value: streetLamps.now }, figureAt: { value: figureShadows.at }, figureLamp: { value: figureShadows.lamp } });
}

/** Everything the shaders know of lamps and of light. Once, before anything is drawn: the character screen is drawn before there is a park. */
export function teachLight(): void {
  teachBulbLight();
  teachHallLight();
  teachPhoneLight();
  teachOneLight();
}
