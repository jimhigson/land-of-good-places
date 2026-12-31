import { type MeshToonMaterial, ShaderChunk } from 'three';

/**
 * **Edges of light and shade with the character of what they fall on**: blades of grass, crumbs of snow, grains of sand,
 * fur. An experiment (Jim, 31 December 2026). The one owner of it, for `toonMaterial()` and `groundMaterial()` alike.
 *
 * It paints nothing of its own. Each point asks for its light, and for the sun's shadow, a little way off: as far as its
 * {@link EdgeKind} says just there. In the middle of a band that is the same light, so there is nothing to see; at an
 * edge the band on one side reaches into the other, in the same two colours. Close to only: where the pattern would be
 * a pixel or two across it shrinks to nothing, and the edge is the plain one.
 *
 * A material that does not ask for it has the shader it always had. The light is moved by its slope over the triangle,
 * so a flat-shaded mesh, whose light has none, gets it on its shadows only.
 */
export interface EdgeKind {
  /** For the shader's cache: its own for each `reach`. */
  readonly name: string;
  /**
   * GLSL, the body of a function of `vec2 at` (metres on the surface) and `float sway` (seconds of breeze), returning
   * a `vec2`: how far off to ask, metres in the same frame. Strands that point along +y return `vec2(0, -height)`.
   */
  readonly reach: string;
  /**
   * For a surface with a shape of its own, like bricks: GLSL, the body of a function of the same two returning a `vec3`.
   * `x` is how high it stands, 0 in a joint to 1 on top, left in `edgeHeight` for the material's own colours; `yz` is the way
   * up its slope along `at`'s axes, about 1 at the steepest, which turns that side to or from every light. Flat ground
   * is `vec3(1, 0, 0)`. Only where a light is near a step already does any of it show.
   */
  readonly height?: string;
  /** How big its pieces are, metres: a strand's width, a crumb's. What it fades by. */
  readonly size: number;
  /** Its pieces are thin across `at`'s x and long up its y, so only the pixels across them count. */
  readonly upright?: true;
  /** Pixels across a piece at which there is none of it, and at which there is all. */
  readonly fade: readonly [none: number, whole: number];
}

/** Seconds of breeze: `World` moves it on with the park's own time, so it stands still when that does. */
export const breezeClock = { value: 0 };
/** Whether whoever is playing has asked for less to move. */
export const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export function blowBreeze(dt: number): void {
  if (!still) breezeClock.value = (breezeClock.value + dt) % 3600;
}

const f = (n: number): string => n.toFixed(4);

/**
 * Strands side by side, about `wide` at the root and up to `tall`, uneven, in tufts, each bent over the way the wind has it:
 * one side of a strand is hollow and the other full. For grass, and a start for fur.
 */
export const strands = (name: string, wide: number, tall: number): EdgeKind => ({
  name,
  size: wide,
  upright: true,
  fade: [1.7, 3],
  reach: /* glsl */ `
  float across = at.x / ${f(wide)}, wind = 0.55 * sin(at.x * 0.7 + at.y * 0.45 - sway * 1.1) + 0.25 * sin(sway * 2.7 + across * 0.9);
  float tuft = 0.62 + 0.38 * sin(across * 0.83 + 1.7 * sin(across * 0.31));
  return vec2(0.0, -${f(tall)} * tuft * max(strandAt(across, wind), 0.8 * strandAt(across * 0.73 + 0.37, wind)));`,
});
/** GLSL: how high a strand stands here, 0 to 1, of a row of them one apart. */
const STRANDS = /* glsl */ `
#ifndef STRANDS
#define STRANDS
float strandAt(float across, float wind) {
  float strand = floor(across), own = fract(sin(strand * 12.9898) * 43758.5453);
  float tip = clamp(0.5 + 0.3 * wind + 0.4 * (own - 0.5), 0.14, 0.86), in_ = across - strand;
  float up = in_ < tip ? in_ / tip : (1.0 - in_) / (1.0 - tip);
  return (0.35 + 0.65 * own) * mix(up, up * up, (in_ < tip) == (tip > 0.5) ? 0.9 : 0.15);
}
#endif`;

/**
 * GLSL for loose crumbs, one to each unit of `at`: in `xy` the way the edge wanders, soft, each about -1 to 1, and in `zw`
 * which way a crumb here is thrown, 0 between crumbs. Guarded, so that any shader may have it from more than one of us.
 */
const CRUMBS = /* glsl */ `
#ifndef CRUMBS
#define CRUMBS
vec4 crumbsAt(vec2 at) {
  vec2 crumb = floor(at);
  vec2 own = fract(sin(vec2(dot(crumb, vec2(12.9898, 78.233)), dot(crumb, vec2(39.346, 11.135)))) * 43758.5453);
  vec2 slow = at * 0.55;
  return vec4(
    sin(slow.y + 1.7 * sin(slow.x * 0.7)), sin(slow.x * 1.1 + 1.7 * sin(slow.y * 0.6)),
    (own * 2.0 - 1.0) * step(length(at - crumb - 0.5 - (own.yx - 0.5) * 0.35), 0.18 + 0.24 * own.x));
}
#endif`;

/** Loose round crumbs `size` across, thrown up to `throw_`, on an edge that wanders by `drift` over a few of them. They keep still. */
export const crumbs = (name: string, size: number, throw_: number, drift: number): EdgeKind => ({
  name,
  size,
  fade: [1.5, 3.5],
  reach: /* glsl */ `
  vec4 crumb = crumbsAt(at / ${f(size)});
  return crumb.xy * ${f(drift)} + crumb.zw * ${f(throw_)};`,
});

/** How big a crumb of snow is. */
const SNOW_CRUMB_METRES = 0.2;
/**
 * Bricks `wide` by twice that, in a herringbone: it suits a path going any way, and has no seam where two meet. Each asks
 * for its light at its own middle, so an edge goes round whole bricks. Some stand a little proud and go over it sooner.
 */
export const bricks = (name: string, wide: number): EdgeKind => ({
  name,
  size: wide,
  fade: [5, 9],
  reach: /* glsl */ `
  vec4 brick = brickAt(at / ${f(wide)});
  float own = fract(sin(dot(at / ${f(wide)} + brick.xy, vec2(12.99, 78.23))) * 437.5);
  return (brick.xy + 0.7 * (own - 0.5)) * ${f(wide)} * smoothstep(0.03, 0.05, brick.z);`,
  height: /* glsl */ `
  vec4 brick = brickAt(at / ${f(wide)});
  float side = 1.0 - smoothstep(0.05, 0.2, brick.z);
  return vec3(smoothstep(0.03, 0.12, brick.z), (brick.w > 0.5 ? vec2(sign(brick.x), 0.0) : vec2(0.0, sign(brick.y))) * side);`,
});
/** GLSL: from a point to the middle of its brick (`xy`), how far in from its side it is (`z`), and whether that side is one across x (`w`). A brick is 1 by 2. */
const BRICKS = /* glsl */ `
#ifndef BRICKS
#define BRICKS
vec4 brickAt(vec2 at) {
  vec2 square = floor(at);
  float k = mod(square.x - square.y, 4.0);
  vec2 half_ = k < 1.5 ? vec2(1.0, 0.5) : vec2(0.5, 1.0);
  vec2 from = square - (k < 0.5 || k > 2.5 ? vec2(0.0) : k < 1.5 ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  vec2 to = from + half_ - at, in_ = half_ - abs(to);
  return vec4(to, min(in_.x, in_.y), step(in_.x, in_.y));
}
#endif`;
export const GRASS_EDGE = strands('grass', 0.09, 0.36);
export const SNOW_EDGE = crumbs('snow', SNOW_CRUMB_METRES, 0.34, 0.15);
export const BRICK_EDGE = bricks('bricks', 0.3);
export const SAND_EDGE = crumbs('sand', 0.11, 0.17, 0.04);

/**
 * GLSL `float snowCrumb(vec2 metres)`, 0..1 and 0.5 in the middle: the lawn's snow edge as a height, for snow that lies on
 * other things and ends where this passes a level of theirs.
 */
export const SNOW_CRUMB = /* glsl */ `${CRUMBS}
#ifndef SNOW_CRUMB
#define SNOW_CRUMB
float snowCrumb(vec2 metres) {
  vec4 crumb = crumbsAt(metres / ${f(SNOW_CRUMB_METRES)});
  return clamp(0.5 + 0.12 * (crumb.x + crumb.y) + 0.3 * crumb.z, 0.0, 1.0);
}
#endif
`;

/** How far the steepest side of a {@link EdgeKind.height} turns the normal. */
const LEAN = 0.12;


export interface RaggedEdges {
  /**
   * GLSL for where a point is on the surface, metres, a `vec2`. It may use `vMapUv` (a material with a map) and
   * `edgeAt`, the vertex's position in the mesh's own space. For the ground, the world; for what moves, itself.
   */
  readonly at: string;
  readonly kind: EdgeKind;
  /** A second kind that takes over as `share`, GLSL for 0..1, goes up: snow over grass. */
  readonly over?: { readonly kind: EdgeKind; readonly share: string };
  /** Its breeze: the park's own unless the caller moves one itself. */
  readonly sway?: { value: number };
  /** Whether the edges of the sun's shadows have it too. */
  readonly shadows?: boolean;
  /**
   * How far behind the first row of the pattern a second one stands at a shadow's edge, metres. For a surface whose shadow
   * is two of its colours down from the open: each row is one. Asks for the shadow twice.
   */
  readonly rows?: number;
  /** The most the light may change by over a piece's reach, in N·L: for a surface that curves away within one, whose slope just here says nothing of there. */
  readonly most?: number;
}

/** No pattern at all. */
export const PLAIN_EDGE: EdgeKind = { name: 'plain', size: 1, fade: [0, 1], reach: 'return vec2(0.0);' };

/**
 * Gives `material`'s edges a pattern. Chains with any `onBeforeCompile` it has, so call it after those. From
 * `#include <map_fragment>` on, a shader has `shifted(value)`: the value asked for that way off; `edgePlace`, which is `at`; and
 * `edgePixel`, the metres a pixel covers.
 */
export function raggedEdges(material: MeshToonMaterial, { at, kind, over, sway = breezeClock, shadows = true, rows = 0, most = 2 }: RaggedEdges): void {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const shaped = kind.height !== undefined;
  const kinds = over ? [kind, over.kind] : [kind];
  const reaches = kinds.map(({ reach }, i) => `vec2 edgeReach${i}(vec2 at, float sway) {${reach}\n}`).join('\n');
  const height = shaped ? `vec3 edgeShape(vec2 at, float sway) {${kind.height}\n}` : '';
  const seen = ({ size, fade, upright }: EdgeKind, i: number): string =>
    `edgeReach${i}(edgePlace, edgeSway) * smoothstep(${f(fade[0])}, ${f(fade[1])}, ${f(size)} / ${upright ? 'max(length(vec2(right.x, up.x)), 1e-6)' : 'edgePixel'})`;
  const own = at.includes('edgeAt');
  const nl = 'float dotNL = dot( normal, lightDirection );';
  const toon = ShaderChunk.gradientmap_pars_fragment;
  if (!toon.includes(nl)) throw new Error('raggedEdges: three.js no longer asks how a surface faces the light the same way');

  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms['edgeSway'] = sway;
    if (own) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 edgeAt;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nedgeAt = position;');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <gradientmap_pars_fragment>',
        /* glsl */ `uniform float edgeSway;
${own ? 'varying vec3 edgeAt;' : ''}
/** How far off to ask, in pixels. */
vec2 edgeShift, edgeSecond, edgePlace;
#define EDGES
float edgePixel;
/** The surface's own shape: how high here, and how it leans the normal, in the camera's space. */
float edgeHeight = 1.0;
vec3 edgeLean = vec3(0.0);
float shifted(float value) { return value + dot(edgeShift, vec2(dFdx(value), dFdy(value))); }
vec3 shifted(vec3 value) { return value + dFdx(value) * edgeShift.x + dFdy(value) * edgeShift.y; }
vec4 second(vec4 value) { return value + dFdx(value) * edgeSecond.x + dFdy(value) * edgeSecond.y; }
float ragged(float value) { return value + clamp( shifted(value) - value, -${f(most)}, ${f(most)} ); }
vec4 shifted(vec4 value) { return value + dFdx(value) * edgeShift.x + dFdy(value) * edgeShift.y; }
${STRANDS}
${CRUMBS}
${BRICKS}
${reaches}
${height}
${toon.replace(nl, `float dotNL = ragged( dot( normal, lightDirection ) )${shaped ? ' + dot( edgeLean, lightDirection )' : ''};`)}`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `{
          edgePlace = ${at};
          vec2 right = dFdx(edgePlace), up = dFdy(edgePlace);
          float turn = right.x * up.y - right.y * up.x;
          edgePixel = max(sqrt(max(dot(right, right), dot(up, up))), 1e-6);
          vec2 off = ${seen(kind, 0)};
          ${over ? `off = mix(off, ${seen(over.kind, 1)}, ${over.share});` : ''}
          mat2 toPixels = mat2(up.y, -right.y, -up.x, right.x) / (abs(turn) < 1e-9 ? 1e-9 : turn);
          edgeShift = toPixels * off;
          ${rows ? `edgeSecond = toPixels * (off * 0.8 - vec2(0.0, ${f(rows)}));` : ''}
          ${shaped ? `vec3 shape = edgeShape(edgePlace, edgeSway);
          float whole = smoothstep(${f(kind.fade[0])}, ${f(kind.fade[1])}, ${f(kind.size)} / edgePixel);
          edgeHeight = mix(1.0, shape.x, whole);
          // One metre along each axis, in pixels, and so in the camera's space (\`vViewPosition\` points at the camera).
          vec2 downhill = -shape.yz * whole * ${f(LEAN)};
          vec2 pixels = toPixels * downhill;
          edgeLean = -(dFdx(vViewPosition) * pixels.x + dFdy(vViewPosition) * pixels.y);` : ''}
        }
        #include <map_fragment>`,
      );
    if (shadows) {
      const asked = /getShadow\( (directionalShadowMap\[ i \][^?]*?) vDirectionalShadowCoord\[ i \] \)/;
      const chunk = ShaderChunk.lights_fragment_begin;
      if (!asked.test(chunk)) throw new Error('raggedEdges: three.js no longer asks for the sun’s shadow the same way');
      const at_ = (moved: string, rest: string): string => `getShadow( ${rest} ${moved}( vDirectionalShadowCoord[ i ] ) )`;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_begin>',
        chunk.replace(asked, (_, rest: string) => (rows ? `0.5 * ( oneShade( ${at_('shifted', rest)} ) + oneShade( ${at_('second', rest)} ) )` : at_('shifted', rest)))
          .replace(/oneShade\(\s*sunOpen\s*\)/, rows ? 'sunOpen' : 'oneShade( sunOpen )'),
      );
    }
  };
  material.customProgramCacheKey = () => `${key} ragged ${kinds.map(({ name }) => name).join('+')} ${at} ${over?.share ?? ''} ${shadows} ${rows} ${most}`;
}
