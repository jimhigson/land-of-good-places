import { Color, type MeshToonMaterial } from 'three';
import { groundLook } from '../art/style/materials';
import { BRICK_EDGE, type EdgeKind, GRASS_EDGE, PLAIN_EDGE, raggedEdges, SAND_EDGE, SNOW_EDGE, strands } from '../art/style/raggedEdges';
import { CAMERA_YAW_DEGREES, PATH_KERB_OVERHANG } from '../core/constants';
import { PALETTE } from '../core/palette';
import { isChristmas } from '../core/season';
import { DRIFTS, lyingSnow, vec3 } from './lyingSnow';

/**
 * **An experiment: the ground outdoors without a painted texture anywhere** (Jim, 31 December 2026: *"textures on the ground
 * would be replaced with shaders that suggest texture on the boundaries instead"*).
 *
 * A ground has a few flat colours, dark to light, and every point of it is one of them. Which one is a single number: the
 * light side and dark side painted on every hill (`Garden.ts`'s `grassColour`), so that there are edges at noon and at
 * night too, and on that how the light falls (`core/oneLight.ts`), a cast shadow being two colours down. What the ground
 * is made of is told where two colours meet, by `art/style/raggedEdges.ts`: blades of grass, crumbs of snow, bricks. A
 * few tufts stand about on the lawn in the next colour down, and a path's kerb is a row of bricks.
 */
const f = (n: number): string => n.toFixed(4);
const ragged = groundLook === 'grass';

/** The painted light, as a share of plain grass, that is the edge of the two darkest greens, and from each edge to the next. */
const PAINT = { from: 0.66, apart: 0.133 } as const;
const GREENS = [0x2f7f3f, 0x469a45, PALETTE.grassDark, PALETTE.grass, PALETTE.grassLight];
const SNOWS = [0x5f78a8, 0x7f95c0, 0xaabfe0, PALETTE.snowShade, PALETTE.snow];
/** For a path, kerb or gravel, shares of its own colour: in shadow, between, and in the open. */
const SHARES = ['vec3(0.42, 0.42, 0.55)', 'vec3(0.68, 0.66, 0.74)', 'vec3(1.0)'];
/** Colours down for all of the light there can be, by how the ground leans; and a cast shadow's. */
const FALL = 2.7;
const SHADOW_FALL = 1.9;
/** The mower's stripes: metres across each, and how much lighter and darker than its own green each step is on them. Every step has just the two. */
const MOWN = { wide: 2, by: 0.075 } as const;
/** One tuft to a square this wide, metres, in this share of them. */
const TUFTS = { apart: 1.9, share: 0.4 } as const;

/** GLSL: `tones` in order, 0 the first, with a pixel's worth of blend where one ends. */
const toned = (name: string, tones: readonly string[]): string => /* glsl */ `
vec3 ${name}(float level) {
  vec${tones.length - 1} past = clamp((level - ${tones.length === 5 ? 'vec4(0.5, 1.5, 2.5, 3.5)' : 'vec2(0.5, 1.5)'}) / clamp(fwidth(level), 1e-5, 0.8) + 0.5, 0.0, 1.0);
  return ${tones.slice(1).reduce((so, tone, i) => `mix(${so}, ${tone}, past[${i}])`, tones[0]!)};
}`;
const colours = (hexes: readonly number[]): string[] => hexes.map((hex) => vec3(new Color(hex)));

const LAWN = (christmas: boolean): string => /* glsl */ `
${toned('greenTone', colours(GREENS))}
${toned('snowTone', colours(SNOWS))}
/** The paint here, how far into the snow or out of it, and how much of a tuft. */
float lawnPaint, lawnSnow, lawnTuft;
${christmas ? '' : 'varying float mownIn;\n/** 1 up one stripe and -1 down the next, nothing where nobody mows. */\nfloat lawnStripe = 0.0;'}
vec3 ownTone(float light, float shadow) {
  float level = lawnPaint + ${f(FALL)} * light - ${f(SHADOW_FALL)} * shadow;
  // Snow is in lighter colours than its paint: in the open it is nearly all white.
  ${christmas ? 'return snowTone(level + 1.0);' : /* glsl */ `vec3 tone = mix(greenTone(level), greenTone(max(level, 1.0) - 1.0), lawnTuft);
  tone *= 1.0 + ${f(MOWN.by)} * lawnStripe;
  return lyingSnow > 0.0 ? mix(tone, snowTone(level + 1.0), clamp(shifted(lawnSnow) / clamp(fwidth(lawnSnow), 1e-5, 1.0) + 0.5, 0.0, 1.0)) : tone;`}
}
/** 1 on a tuft of three blades, their feet at \`at\`'s lower edge. */
float tuftAt(vec2 at) {
  vec2 square = floor(at / ${f(TUFTS.apart)});
  vec2 own = fract(sin(vec2(dot(square, vec2(12.9898, 78.233)), dot(square, vec2(39.346, 11.135)))) * 43758.5453);
  if (own.x > ${f(TUFTS.share)}) return 0.0;
  vec2 in_ = at - (square + 0.25 + 0.5 * vec2(own.y, fract(own.x * 17.0))) * ${f(TUFTS.apart)};
  float lean = 0.05 * sin(edgeSway * 1.3 + own.y * 20.0), blade = clamp(floor(in_.x / 0.07 + 0.5), -1.0, 1.0);
  float tall = 0.25 - 0.07 * abs(blade) - 0.04 * blade, up = in_.y / tall;
  float off = abs(in_.x - blade * (0.05 + 0.09 * up * up) - lean * up * up) - 0.03 * (1.0 - up * up);
  return up < 0.0 || up > 1.0 ? 0.0 : clamp(0.5 - off / edgePixel, 0.0, 1.0) * smoothstep(1.7, 3.0, 0.09 / edgePixel);
}`;

const SHARED = /* glsl */ `
${toned('shareTone', SHARES)}
vec3 groundOwn;
/** How far into the snow, or out of it (\`lyingSnow.ts\`'s \`snowDriftsOn\`). */
float groundSnow = -1.0;
#ifdef PATH_SNOW
varying vec2 pathTrodden;
${DRIFTS}
${toned('snowTone', colours(SNOWS))}
#endif
vec3 ownTone(float light, float shadow) {
  vec3 tone = groundOwn * shareTone(2.0 - 2.0 * shadow);
#ifdef PATH_SNOW
  if (lyingSnow > 0.3) tone = mix(tone, snowTone(4.0 - ${f(SHADOW_FALL)} * shadow), clamp(shifted(groundSnow) / clamp(fwidth(groundSnow), 1e-5, 1.0) + 0.5, 0.0, 1.0));
#endif
  return tone;
}
/** 1 on a pebble, about one to every few squares of \`size\`. */
float pebbleAt(vec2 at, float size, float share) {
  vec2 square = floor(at / size);
  vec2 own = fract(sin(vec2(dot(square, vec2(12.9898, 78.233)), dot(square, vec2(39.346, 11.135)))) * 43758.5453);
  if (own.x > share) return 0.0;
  vec2 in_ = at / size - square - 0.5 - (vec2(own.y, fract(own.x * 17.0)) - 0.5) * 0.5;
  float round_ = length(in_ * vec2(1.0, 1.0 + own.y)) - 0.13 - 0.1 * fract(own.y * 7.0);
  return clamp(0.5 - round_ * size / edgePixel, 0.0, 1.0) * smoothstep(3.0, 6.0, size / edgePixel);
}`;

/** The way up the screen as she sees the park, for blades: turns metres of world x, z into metres across and up it. */
const yaw = (CAMERA_YAW_DEGREES * Math.PI) / 180;
const [sin, cos] = [f(Math.sin(yaw)), f(Math.cos(yaw))];
const UP_SCREEN = `mat2(${cos}, -${sin}, -${sin}, -${cos}) * edgeAt.xz`;

/** Gives a material tones of its own (`core/oneLight.ts`). Before `raggedEdges`, whose words `declare` uses. */
function ownTones(material: MeshToonMaterial, name: string, declare: string, swap: (fragment: string) => string): void {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.defines = { ...material.defines, OWN_TONES: '', LAMP_FIGURES: '' };
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms['lyingSnow'] = lyingSnow;
    shader.fragmentShader = swap(shader.fragmentShader).replace('#include <gradientmap_pars_fragment>', `#include <gradientmap_pars_fragment>\n${declare}`);
  };
  material.customProgramCacheKey = () => `${key} tones ${name} ${ragged}`;
}

/** The lawn's `material`, drawn in the world's own space, whose vertex colours are `plain` where nothing shades it. `tileMetres` is what `mowsLawn` measures by. Call it last. */
export function bandsLawn(material: MeshToonMaterial, tileMetres: number, plain: Readonly<Color>): void {
  if (groundLook === 'blended') return;
  const christmas = isChristmas();
  ownTones(material, `lawn ${christmas}`, (christmas ? '' : DRIFTS) + LAWN(christmas), (fragment) =>
    fragment
      .replace(
        '#include <color_fragment>',
        /* glsl */ `lawnPaint = shifted(0.5 + (vColor.g / ${f(plain.g * (christmas ? 1.08 : 1))} - ${f(PAINT.from)}) / ${f(PAINT.apart)});
        ${christmas ? '' : `{
          // Along world x, a slant on her screen, so that blades stand across every edge; each is a pixel wide, and it is gone before a stripe is a few.
          float across = edgeAt.z / ${f(MOWN.wide)}, pixel = max(fwidth(across), 1e-5), at = shifted(across), side = floor(at + 0.5);
          lawnStripe = (mod(side, 2.0) * 2.0 - 1.0) * clamp((at - side) / pixel, -1.0, 1.0) * smoothstep(0.16, 0.06, pixel) * clamp(shifted(mownIn) / max(fwidth(mownIn), 1e-5), 0.0, 1.0);
        }`}
        lawnTuft = ${ragged && !christmas ? 'tuftAt(edgePlace) * step(lawnSnow, 0.0)' : '0.0'};`,
      )
      .replace(
        '#include <map_fragment>',
        christmas ? '#include <map_fragment>' : /* glsl */ `// Patches of snow that grow until they meet.
        lawnSnow = lyingSnow > 0.0 ? lyingSnow - 0.06 - 0.88 * smoothstep(0.24, 0.76, 0.65 * drift(edgeAt.xz * 1.05) + 0.35 * drift(edgeAt.xz * 2.0 + 7.0)) : -1.0;
        #include <map_fragment>`,
      )
      .replaceAll('vMapUv', `(edgeAt.xz / ${f(tileMetres)})`)
      // The mown lawn is a colour up from the rest.
      .replace(/diffuseColor\.rgb = mix\(diffuseColor\.rgb, vec3\([^)]*\), clamp\(0\.5 - outside \/ fwidth\(outside\), 0\.0, 1\.0\)\);/, 'lawnPaint += step(shifted(outside), 0.0);'),
  );
  const kind = !ragged ? PLAIN_EDGE : christmas ? SNOW_EDGE : GRASS_EDGE;
  if (!christmas) {
    const before = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float mown;\nvarying float mownIn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nmownIn = mown;');
    };
  }
  raggedEdges(material, { at: UP_SCREEN, kind, ...(ragged && !christmas ? { over: { kind: SNOW_EDGE, share: 'step(0.0, lawnSnow)' } } : {}), rows: 0.17 });
}

/** Shorter blades than the lawn's, for a kerb to have standing over it. */
const VERGE_EDGE: EdgeKind = strands('verge', 0.06, 0.2);
/** One of a kerb's bricks along the path, metres. */
const KERB_BRICK = 0.36;

/** A path, its kerb (`verge` where grass leans in over its outer edge, whose `uv.x` is 0 there and 1 at the paving), or gravel. */
export function grainsGround<T extends MeshToonMaterial>(material: T, of: 'path' | 'kerb' | 'verge' | 'gravel'): T {
  if (groundLook === 'blended') return material;
  const verge = of === 'verge' && ragged;
  // three only hands on the `uv` of a material with a map, unless told.
  if (verge) material.defines = { ...material.defines, USE_UV: '' };
  ownTones(material, of, SHARED, (fragment) =>
    fragment.replace('#include <map_fragment>', /* glsl */ `#ifdef PATH_SNOW
      if (lyingSnow > 0.3) groundSnow = snowLeft(pathTrodden) - 0.06 - snowLate(edgeAt.xz);
#endif
      #include <map_fragment>`).replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      ${verge ? `if (shifted(vUv.x) < 0.0) discard;
      // Its own bricks, side by side along the path, with a joint between: the kerb is all rim, so they always show.
      float along = fract(vUv.y * ${f(PATH_KERB_OVERHANG / KERB_BRICK)}) * ${f(KERB_BRICK)};
      float joint = clamp(0.5 - (min(along, ${f(KERB_BRICK)} - along) - 0.02) / edgePixel, 0.0, 1.0) * smoothstep(5.0, 9.0, ${f(KERB_BRICK)} / edgePixel);
      diffuseColor.rgb = mix(diffuseColor.rgb, ${vec3(new Color(PALETTE.pathSandDark))}, joint);
      // From here on it is stone, not the grass that leans in over it.
      edgeShift = vec2(0.0);
      edgeHeight = mix(1.0, stoneHigh(min(min(along, ${f(KERB_BRICK)} - along), vUv.x * ${f(PATH_KERB_OVERHANG)}) / ${f(KERB_BRICK)}), smoothstep(5.0, 9.0, ${f(KERB_BRICK)} / edgePixel));` : ''}
      ${of === 'gravel' && ragged ? `diffuseColor.rgb = mix(diffuseColor.rgb, ${vec3(new Color(PALETTE.stoneGreyDeep))}, pebbleAt(edgePlace, 0.24, 0.75));` : ''}
      groundOwn = diffuseColor.rgb;
      // Snow fills the gaps between the stones.
      if (groundSnow > 0.0) edgeHeight = 1.0;`,
    ),
  );
  const kind = !ragged ? PLAIN_EDGE : verge ? (isChristmas() ? SNOW_EDGE : VERGE_EDGE) : of === 'gravel' ? SAND_EDGE : BRICK_EDGE;
  raggedEdges(material, { at: verge ? UP_SCREEN : 'edgeAt.xz', kind, ...(verge ? { stones: true } : {}), ...(of === 'path' && ragged ? { over: { kind: SNOW_EDGE, share: 'step(0.0, groundSnow)' } } : {}), rows: 0.17 });
  return material;
}
