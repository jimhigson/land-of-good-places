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
   * `x` is how high it stands, 0 in a joint to 1 on top, and the shadow's edge comes to low ground first; `yz` is the way
   * up its slope along `at`'s axes, about 1 at the steepest, which turns that side to or from every light. Flat ground
   * is `vec3(1, 0, 0)`. Only where a light is near a step already does any of it show.
   */
  readonly height?: string;
  /** How big its pieces are, metres: a strand's width, a crumb's. What it fades by. */
  readonly size: number;
  /** Pixels across a piece at which there is none of it, and at which there is all. */
  readonly fade: readonly [none: number, whole: number];
}

/** Seconds of breeze: `World` moves it on with the park's own time, so it stands still when that does. */
export const breezeClock = { value: 0 };
const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export function blowBreeze(dt: number): void {
  if (!still) breezeClock.value = (breezeClock.value + dt) % 3600;
}

const f = (n: number): string => n.toFixed(4);

/** Strands side by side, `wide` at the root and up to `tall`, each leaning over the next as gusts pass. For grass, and a start for fur. */
export const strands = (name: string, wide: number, tall: number): EdgeKind => ({
  name,
  size: wide,
  fade: [2.2, 4.5],
  reach: /* glsl */ `
  float across = at.x / ${f(wide)}, strand = floor(across), own = fract(sin(strand * 12.9898) * 43758.5453);
  float tip = 0.5 + 0.24 * sin(at.x * 0.3 + at.y * 0.2 - sway * 1.1) + 0.12 * sin(sway * 2.7 + own * 6.28);
  across -= strand;
  return vec2(0.0, -${f(tall)} * (0.4 + 0.6 * own) * min(across / tip, (1.0 - across) / (1.0 - tip)));`,
});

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
  fade: [4, 8],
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
export const GRASS_EDGE = strands('grass', 0.24, 0.85);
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
const LEAN = 0.3;

/** three's own asking for the sun's shadow, with the shadow's strength picked out. */
const SUN_SHADOW = /getShadow\( (directionalShadowMap\[ i \], directionalLightShadow\.shadowMapSize,) (directionalLightShadow\.shadowIntensity),([^?]*?) \)(?= : 1\.0)/;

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
  /** Cuts the sun's shadows here to a clean edge, where they are soft everywhere else. */
  readonly hardShadows?: boolean;
}

/** No pattern at all: for a surface that only wants its shadows hard. */
export const PLAIN_EDGE: EdgeKind = { name: 'plain', size: 1, fade: [0, 1], reach: 'return vec2(0.0);' };

/**
 * Gives `material`'s edges a pattern. Chains with any `onBeforeCompile` it has, so call it after those. From
 * `#include <map_fragment>` on, a shader has `shifted(value)`: the value asked for that way off; `edgePlace`, which is `at`; and
 * `edgePixel`, the metres a pixel covers.
 */
export function raggedEdges(material: MeshToonMaterial, { at, kind, over, sway = breezeClock, shadows = true, hardShadows = false }: RaggedEdges): void {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const shaped = kind.height !== undefined;
  const kinds = over ? [kind, over.kind] : [kind];
  const reaches = kinds.map(({ reach }, i) => `vec2 edgeReach${i}(vec2 at, float sway) {${reach}\n}`).join('\n');
  const height = shaped ? `vec3 edgeShape(vec2 at, float sway) {${kind.height}\n}` : '';
  const seen = ({ size, fade }: EdgeKind, i: number): string =>
    `edgeReach${i}(edgePlace, edgeSway) * smoothstep(${f(fade[0])}, ${f(fade[1])}, ${f(size)} / edgePixel)`;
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
vec2 edgeShift, edgePlace;
float edgePixel;
/** The surface's own shape: how high here, and how it leans the normal, in the camera's space. */
float edgeHeight = 1.0;
vec3 edgeLean = vec3(0.0);
float shifted(float value) { return value + dot(edgeShift, vec2(dFdx(value), dFdy(value))); }
vec4 shifted(vec4 value) { return value + dFdx(value) * edgeShift.x + dFdy(value) * edgeShift.y; }
${CRUMBS}
${BRICKS}
${reaches}
${height}
${toon.replace(nl, `float dotNL = shifted( dot( normal, lightDirection ) )${shaped ? ' + dot( edgeLean, lightDirection )' : ''};`)}`,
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
          edgeShift = vec2(up.y * off.x - up.x * off.y, right.x * off.y - right.y * off.x) / (abs(turn) < 1e-9 ? 1e-9 : turn);
          ${shaped ? `vec3 shape = edgeShape(edgePlace, edgeSway);
          float whole = smoothstep(${f(kind.fade[0])}, ${f(kind.fade[1])}, ${f(kind.size)} / edgePixel);
          edgeHeight = mix(1.0, shape.x, whole);
          // One metre along each axis, in pixels, and so in the camera's space (\`vViewPosition\` points at the camera).
          vec2 downhill = -shape.yz * whole * ${f(LEAN)};
          vec2 pixels = vec2(up.y * downhill.x - up.x * downhill.y, right.x * downhill.y - right.y * downhill.x) / (abs(turn) < 1e-9 ? 1e-9 : turn);
          edgeLean = -(dFdx(vViewPosition) * pixels.x + dFdy(vViewPosition) * pixels.y);` : ''}
        }
        #include <map_fragment>`,
      );
    if (shadows || hardShadows) {
      const asks = 'vDirectionalShadowCoord[ i ]';
      if (!ShaderChunk.lights_fragment_begin.includes(asks)) throw new Error('raggedEdges: three.js no longer asks for the sun’s shadow the same way');
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_begin>',
        (shadows ? ShaderChunk.lights_fragment_begin.replaceAll(asks, `shifted( ${asks} )`) : ShaderChunk.lights_fragment_begin).replace(
          SUN_SHADOW,
          (all: string, map: string, strength: string, rest: string) =>
            hardShadows ? `mix( 1.0, smoothstep( 0.42, 0.58, getShadow( ${map} 1.0,${rest} ) - 0.4 * ( 1.0 - edgeHeight ) ), ${strength} )` : all,
        ),
      );
    }
  };
  material.customProgramCacheKey = () => `${key} ragged ${kinds.map(({ name }) => name).join('+')} ${at} ${over?.share ?? ''} ${shadows} ${hardShadows}`;
}
