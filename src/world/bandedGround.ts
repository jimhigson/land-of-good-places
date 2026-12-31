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
 * Every area is one flat colour. The lawn has four greens: the light side and dark side painted on every hill
 * (`Garden.ts`'s `grassColour`), cut into bands, so it has edges at noon and at night too, when the light itself is in
 * one band all over it. What a ground is made of is told where two colours meet, by `art/style/raggedEdges.ts`: blades
 * of grass, crumbs of snow, bricks. A few tufts stand about on the lawn, flat too, and a path's kerb is a row of bricks.
 */
const f = (n: number): string => n.toFixed(4);
const ragged = groundLook === 'grass';

/** Where one green ends and the next begins, as shares of plain grass: a quarter of the park or so is in each. */
const TURNS = [0.77, 0.9, 1.06] as const;
const GREENS = [0x469a45, PALETTE.grassDark, PALETTE.grass, PALETTE.grassLight];
const SNOWS = [0xb9cbe8, 0xd6e2f5, PALETTE.snowShade, PALETTE.snow];
/** One tuft to a square this wide, metres, in this share of them. */
const TUFTS = { apart: 2.6, share: 0.34 } as const;

const tones = (name: string, hexes: readonly number[]): string => {
  const [first, ...rest] = hexes.map((hex) => vec3(new Color(hex)));
  return `vec3 ${name}(vec3 past) { return ${rest.reduce((so, tone, i) => `mix(${so}, ${tone}, past[${i}])`, first!)}; }`;
};

const LAWN = /* glsl */ `
${tones('greenTone', GREENS)}
${tones('snowTone', SNOWS)}
/** 1 on a tuft of three blades, their feet at \`at\`'s lower edge. */
float tuftAt(vec2 at) {
  vec2 square = floor(at / ${f(TUFTS.apart)});
  vec2 own = fract(sin(vec2(dot(square, vec2(12.9898, 78.233)), dot(square, vec2(39.346, 11.135)))) * 43758.5453);
  if (own.x > ${f(TUFTS.share)}) return 0.0;
  vec2 in_ = at - (square + 0.25 + 0.5 * vec2(own.y, fract(own.x * 17.0))) * ${f(TUFTS.apart)};
  float lean = 0.09 * sin(edgeSway * 1.3 + own.y * 20.0), blade = clamp(floor(in_.x / 0.13 + 0.5), -1.0, 1.0);
  float tall = 0.42 - 0.12 * abs(blade) - 0.06 * blade, up = in_.y / tall;
  float off = abs(in_.x - blade * (0.1 + 0.12 * up) - lean * up * up) - 0.065 * (1.0 - up);
  return up < 0.0 || up > 1.0 ? 0.0 : clamp(0.5 - off / edgePixel, 0.0, 1.0) * smoothstep(1.5, 3.0, 0.13 / edgePixel);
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
const upScreen = `mat2(${cos}, -${sin}, -${sin}, -${cos})`;

/** Puts `colour` in place of the colour a material had, before anything that reads `edgePlace` or `shifted` in it. */
function flat(material: MeshToonMaterial, name: string, declare: string, swap: (fragment: string) => string): void {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms['lyingSnow'] = lyingSnow;
    shader.fragmentShader = swap(shader.fragmentShader).replace('#include <gradientmap_pars_fragment>', `#include <gradientmap_pars_fragment>\n${declare}`);
  };
  material.customProgramCacheKey = () => `${key} flat ${name} ${ragged}`;
}

/** The lawn's `material`, whose `uv` is its world x, z over `tileMetres` and whose vertex colours are `plain` where nothing shades it. Call it last. */
export function bandsLawn(material: MeshToonMaterial, tileMetres: number, plain: Readonly<Color>): void {
  if (groundLook === 'blended') return;
  const christmas = isChristmas();
  // three only hands on the `uv` of a material with a map, unless told.
  material.defines = { ...material.defines, USE_UV: '' };
  flat(material, `lawn ${christmas}`, (christmas ? '' : DRIFTS) + LAWN, (fragment) =>
    fragment
      .replace(
        '#include <color_fragment>',
        /* glsl */ `float paint = vColor.g / ${f(plain.g * (christmas ? 1.08 : 1))};
        vec3 past = clamp((shifted(paint) - vec3(${TURNS.map(f).join(', ')})) / max(fwidth(paint), 1e-6) + 0.5, 0.0, 1.0);
        ${ragged ? `float tuft = ${christmas ? '0.0' : 'tuftAt(edgePlace) * (1.0 - snowHere)'};
        // A tuft is in the next darker green, or on the darkest the next lighter.
        past = mix(past, past.x < 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(past.y, past.z, 0.0), tuft);` : ''}
        diffuseColor.rgb *= ${christmas ? 'snowTone(past)' : `greenTone(past)`};
        ${christmas ? '' : 'if (lyingSnow > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, snowTone(past) * 1.12, clamp(shifted(snowOver) / max(fwidth(snowOver), 1e-6) + 0.5, 0.0, 1.0));'}
        #define MOWN_BY(outside) (shifted(outside) / max(fwidth(outside), 1e-6))`,
      )
      .replace(
        '#include <map_fragment>',
        christmas ? '#include <map_fragment>' : /* glsl */ `// How far into the snow, or out of it: patches that grow until they meet.
        vec2 snowAt = vUv * ${f(tileMetres)};
        float snowOver = lyingSnow > 0.0 ? lyingSnow - 0.06 - 0.88 * smoothstep(0.24, 0.76, 0.65 * drift(snowAt * 1.05) + 0.35 * drift(snowAt * 2.0 + 7.0)) : -1.0;
        float snowHere = step(0.0, snowOver);
        #include <map_fragment>`,
      )
      .replaceAll('vMapUv', 'vUv')
      .replace('outside / fwidth(outside)', christmas ? 'MOWN_BY(outside)' : 'MOWN_BY(outside) + snowHere * 1e3'),
  );
  const at = `${upScreen} * (vUv * ${f(tileMetres)})`;
  const kind = !ragged ? PLAIN_EDGE : christmas ? SNOW_EDGE : GRASS_EDGE;
  raggedEdges(material, { at, kind, ...(ragged && !christmas ? { over: { kind: SNOW_EDGE, share: 'snowHere' } } : {}), shadows: ragged, hardShadows: true });
}

/** Shorter blades than the lawn's, for a kerb to have standing over it. */
const KERB_BRICK = 0.36;
const VERGE_EDGE: EdgeKind = strands('verge', 0.15, 0.4);

/** A path, its kerb (`verge` where grass leans in over its outer edge, whose `uv.x` is 0 there and 1 at the paving), or gravel. */
export function grainsGround<T extends MeshToonMaterial>(material: T, of: 'path' | 'kerb' | 'verge' | 'gravel'): T {
  if (groundLook === 'blended') return material;
  const verge = of === 'verge' && ragged;
  if (verge) material.defines = { ...material.defines, USE_UV: '' };
  if (ragged) {
    const stones = of === 'gravel';
    flat(material, of, LAWN, (fragment) =>
      fragment.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${verge ? `if (shifted(vUv.x) < 0.0) discard;
        // Its own bricks, side by side along the path, with a joint between: the kerb is all rim, so they always show.
        float along = fract(vUv.y * ${f(PATH_KERB_OVERHANG / KERB_BRICK)}) * ${f(KERB_BRICK)};
        float joint = clamp(0.5 - (min(along, ${f(KERB_BRICK)} - along) - 0.02) / edgePixel, 0.0, 1.0) * smoothstep(5.0, 9.0, ${f(KERB_BRICK)} / edgePixel);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${vec3(new Color(PALETTE.pathSandDark))}, joint);` : ''}
        ${stones ? `diffuseColor.rgb = mix(diffuseColor.rgb, ${vec3(new Color(PALETTE.stoneGreyDeep))}, pebbleAt(edgePlace, 0.24, 0.75));` : ''}`,
      ),
    );
  }
  raggedEdges(material, { at: verge ? `${upScreen} * edgeAt.xz` : 'edgeAt.xz', kind: !ragged ? PLAIN_EDGE : verge ? (isChristmas() ? SNOW_EDGE : VERGE_EDGE) : of === 'gravel' ? SAND_EDGE : BRICK_EDGE, shadows: ragged, hardShadows: true });
  return material;
}

