import { ShaderChunk } from 'three';

/**
 * **All the light on a toon thing, snapped once** (Jim, 31 December 2026: *"shadow and lighting should snap to the same
 * palette colours as everything else, including our shader textures"*). An experiment: `?ground=blended` is the game without it.
 *
 * three snaps how a surface faces a light, and then multiplies by the shadow and adds the sky, both smooth, so what is on
 * the screen is no colour of the ramp's. Here the sun, its shadow, the other lights and the sky are gathered into one
 * number, 0 to 1, and that is looked up in the material's ramp. So at one moment a surface has as many colours as its ramp
 * has steps, and in shadow it is one of the same. How bright the steps are follows the hour smoothly; which step a point is
 * on moves with the sun, except that what faces up is always on the top one, or every roof and lawn would drop a step at once.
 *
 * Lamps come after: what they change is in steps too ({@link LAMPS}); `?lamps=smooth` leaves them as they were, to compare.
 *
 * A material can have colours of its own in place of its ramp's shares of one: it defines `OWN_TONES`, and a function
 * `vec3 ownTone(float light, float flat_)`, given the light and what flat open ground has.
 */
const asked = new URLSearchParams(typeof location === 'undefined' ? '' : (location.search ?? ''));
export const oneLook = asked.get('ground') !== 'blended';

/** As high as the sun is taken to be at the lowest, as the sine: above half, so that what faces up is on the top step. */
const LOWEST_SUN = 0.56;
/** What the sky counts for beside the sun, as a share of its light. Little: it is most of what is left in a shadow. */
const SKY_COUNTS = 0.25;
/** Steps the lamps' light goes up by, to one of a white thing's whole brightness on the screen. */
const LAMP_STEPS = 5;

const PARS = /* glsl */ `
#ifdef EDGES
#define leant(to) dot(edgeLean, to)
#else
#define leant(to) 0.0
#define shifted(value) (value)
#define ragged(value) (value)
#endif
float oneFacing = 0.0, oneOpen = 0.0, oneFlat = 0.0, oneWhole = 0.0;
vec3 oneColour = vec3(0.0), oneBase = vec3(0.0);
const vec3 oneEye = vec3(0.2126, 0.7152, 0.0722);
/** A shadow's soft edge made narrow, and the faint speckle on what the sun only grazes made none. \`?shade=off\` has no shadows: the colours left must be the same. */
float oneShade(float open) { return ${asked.get('shade') === 'off' ? '1.0' : 'smoothstep(0.12, 0.72, open)'}; }
/** Takes a far-off light into account, of which \`open\` gets past what is in its way. */
void oneLight(const in IncidentLight light, const in vec3 normal, const in float open) {
  vec3 up = viewMatrix[1].xyz;
  float high = dot(light.direction, up), raised = max(high, ${LOWEST_SUN.toFixed(2)});
  vec3 along = light.direction - up * high;
  vec3 to = along * sqrt((1.0 - raised * raised) / max(dot(along, along), 1e-4)) + up * raised;
  float facing = (ragged(dot(normal, to)) + leant(to)) * 0.5 + 0.5, counts = dot(light.color, oneEye);
  oneFacing += counts * min(facing, open);
  oneOpen += counts * facing;
  oneFlat += counts * (raised * 0.5 + 0.5);
  oneWhole += counts;
  oneColour += light.color;
}
/** The same for the sky, whose light is that of the ground below and, the more so the more a surface faces up, its own. */
vec3 oneSky(const in HemisphereLight sky, const in vec3 normal) {
  vec3 own = max(sky.skyColor - sky.groundColor, vec3(0.0));
  float facing = ragged(dot(normal, sky.direction)) * 0.5 + 0.5, counts = ${SKY_COUNTS.toFixed(2)} * dot(own, oneEye);
  oneFacing += counts * facing;
  oneOpen += counts * facing;
  oneFlat += counts;
  oneWhole += counts;
  oneColour += own;
  return min(sky.skyColor, sky.groundColor);
}
/** The ramp at \`light\`, one step or the next: a pixel an edge runs through has some of both. */
float oneStep(float light) {
#ifdef USE_GRADIENTMAP
  int last = textureSize(gradientMap, 0).x - 1;
  float at = light * float(last + 1), edge = floor(at + 0.5);
  int over = int(edge);
  return mix(texelFetch(gradientMap, ivec2(clamp(over - 1, 0, last), 0), 0).r, texelFetch(gradientMap, ivec2(clamp(over, 0, last), 0), 0).r,
    clamp((at - edge) / clamp(fwidth(at), 1e-5, 1.0) + 0.5, 0.0, 1.0));
#else
  return light < 0.7 ? 0.7 : 1.0;
#endif
}
#ifdef OWN_TONES
vec3 ownTone(float light, float flat_);
#endif
`;

/** Once every far-off light and the sky are in. */
const SNAP = /* glsl */ `
#ifdef TOON
{
  float whole = max(oneWhole, 1e-5), oneNow = 1.0, oneUnshaded = 1.0;
#ifdef OWN_TONES
  material.diffuseColor = ownTone(oneFacing / whole, oneFlat / whole);
#else
  oneNow = oneStep(oneFacing / whole);
  oneUnshaded = oneStep(oneOpen / whole);
#endif
  vec3 all = BRDF_Lambert(material.diffuseColor) * oneColour;
  reflectedLight.directDiffuse += all * oneNow;
  shadowTook += all * max(0.0, oneUnshaded - oneNow);
  oneBase = RECIPROCAL_PI * (oneColour * oneNow + irradiance);
}
#endif
`;

/**
 * What lamps, bulbs and beams have added, or a dark hall taken away, goes up and down in steps as the eye sees them, in each
 * of red, green and blue: a pool of coloured light has rings of a few flat tints.
 */
const LAMPS = /* glsl */ `
#ifdef TOON
{
  vec3 own = max(material.diffuseColor, vec3(0.01));
  vec3 was = pow(oneBase, vec3(0.4545)), more = pow(max((reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / own, vec3(0.0)), vec3(0.4545)) - was;
  if (max(abs(more.r), max(abs(more.g), abs(more.b))) > 0.004) {
    vec3 at = more * ${LAMP_STEPS.toFixed(1)}, edge = floor(at) + 0.5;
    at = edge - 0.5 + clamp((at - edge) / clamp(fwidth(at), vec3(1e-5), vec3(1.0)) + 0.5, 0.0, 1.0);
    reflectedLight.directDiffuse = own * pow(max(was + at / ${LAMP_STEPS.toFixed(1)}, vec3(0.0)), vec3(2.2)) - reflectedLight.indirectDiffuse;
  }
}
#endif
`;

function swap(chunk: string, asks: string, gives: string): string {
  if (!chunk.includes(asks)) throw new Error(`oneLight: the shaders no longer say ${asks.slice(0, 60)}`);
  return chunk.replace(asks, () => gives);
}

/** Once, before anything is drawn, after \`teachBulbLight\` and the other lamps, whose words it changes. */
export function teachOneLight(): void {
  if (!oneLook || ShaderChunk.lights_toon_pars_fragment.includes('oneFacing')) return;
  ShaderChunk.lights_toon_pars_fragment += PARS;
  let chunk = ShaderChunk.lights_fragment_begin;
  const from = chunk.indexOf('sunWas = reflectedLight.directDiffuse;'), last = 'shadowTook += sunWas;', to = chunk.indexOf(last, from);
  if (from < 0 || to < 0) throw new Error('oneLight: bulbLightShader no longer counts the sun’s shadow the same way');
  chunk = chunk.slice(0, from) + 'oneLight( directLight, geometryNormal, oneShade( sunOpen ) );' + chunk.slice(to + last.length);
  const sky = 'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );';
  chunk = swap(chunk, sky, `#ifdef TOON\n irradiance += oneSky( hemisphereLights[ i ], geometryNormal );\n#else\n ${sky}\n#endif`);
  ShaderChunk.lights_fragment_begin = swap(chunk, '#ifdef USE_LIGHT_PROBES_GRID', `${SNAP}\n#ifdef USE_LIGHT_PROBES_GRID`);
  if (asked.get('lamps') !== 'smooth') ShaderChunk.aomap_fragment += LAMPS;
}
