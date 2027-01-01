import { type MeshToonMaterial, ShaderChunk } from 'three';
import { COAT_FRAGMENT, COAT_PLACE, COAT_VERTEX, COAT_WAYS } from './coatShape';
import { LAWN_GUSTS, lawnWind } from '../../world/lawnWind';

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
   * GLSL, the body of a function of `vec2 at` (metres on the surface), returning a `vec2`: how far off to ask, metres in the same frame. Strands that point along +y return `vec2(0, -height)`.
   */
  readonly reach: string;
  /**
   * For a surface with a shape of its own, like bricks: GLSL, the body of a function of the same returning a `vec3`.
   * `x` is how high it stands, 0 in a joint to 1 on top, left in `edgeHeight` for the material's own colours; `yz` is the way
   * up its slope along `at`'s axes, about 1 at the steepest, which turns that side to or from every light. Flat ground
   * is `vec3(1, 0, 0)`. Only where a light is near a step already does any of it show.
   */
  readonly height?: string;
  /** How big its pieces are, metres: a strand's width, a crumb's. What it fades by. */
  readonly size: number;
  /** Its pieces are thin across `at`'s x and long up its y, so only the pixels across them count. */
  readonly upright?: true;
  /** It bends in the wind (`world/lawnWind.ts`), so `at` must be metres across her screen and up it. */
  readonly bends?: true;
  /** Pixels across a piece at which there is none of it, and at which there is all. */
  /** How many of the page's own pixels a piece covers when it is gone, and when it is all there: under a few it is no more than noise. */
  readonly fade: readonly [none: number, whole: number];
}

const f = (n: number): string => n.toFixed(4);

/** Blades of grass; a path's bricks; and boards and blocks, as {@link EdgeKind.fade} (Jim, 1 Jan 2027: *"with fading out for both, once the blades are less than a few pixels"*). */
export const GRASS_FADE = [4, 7.5] as const;
export const BRICK_FADE = [8, 13] as const;
const BOARD_FADE = [12, 20] as const;

/**
 * Strands side by side, about `wide` at the root and up to `tall`, uneven, in tufts, each bent over the way the wind has it:
 * one side of a strand is hollow and the other full. For grass, and a start for fur.
 */
export const strands = (name: string, wide: number, tall: number): EdgeKind => ({
  name,
  size: wide,
  upright: true,
  bends: true,
  fade: GRASS_FADE,
  reach: /* glsl */ `
  float across = at.x / ${f(wide)}, wind = blownAt(at, floor(across));
  float tuft = 0.62 + 0.38 * sin(across * 0.83 + 1.7 * sin(across * 0.31));
  return vec2(0.0, -${f(tall)} * tuft * max(strandAt(across, wind), 0.8 * strandAt(across * 0.73 + 0.37, wind)));`,
});
/**
 * GLSL: how far over the wind has a blade, -1 to 1 and to the right on her screen, `own` telling it from the next. It leans
 * as the wind blows, and trembles on that, more in a gust, a little behind its neighbour.
 */
const BLOWN = /* glsl */ `
uniform vec2 lawnGusts[${LAWN_GUSTS}];
uniform vec3 lawnWay;
uniform float lawnClock;
float blownAt(vec2 at, float own) {
  float place = clamp(dot(at, lawnWay.xy) + lawnWay.z, 0.0, ${f(LAWN_GUSTS - 1.001)});
  int from = int(place);
  vec2 gust = mix(lawnGusts[from], lawnGusts[from + 1], place - float(from));
  float lean = 0.3 * gust.x + gust.y * (0.13 * sin(lawnClock * 1.6 - at.x * 0.7 - at.y * 0.45) + 0.05 * sin(lawnClock * 2.9 + own * 0.9));
  return lean / sqrt(1.0 + lean * lean);
}`;
/** GLSL: how high a strand stands here, 0 to 1, of a row of them one apart. */
const STRANDS = /* glsl */ `
#ifndef STRANDS
#define STRANDS
float strandAt(float across, float wind) {
  float strand = floor(across), own = fract(sin(strand * 12.9898) * 43758.5453);
  float tip = clamp(0.5 + 0.34 * wind + 0.36 * (own - 0.5), 0.12, 0.88), in_ = across - strand;
  // Which side of it is hollow goes over with the tip, by degrees.
  float over = smoothstep(0.35, 0.65, tip);
  float up = in_ < tip ? in_ / tip : (1.0 - in_) / (1.0 - tip);
  return (0.35 + 0.65 * own) * mix(up, up * up, 0.15 + 0.75 * (in_ < tip ? over : 1.0 - over));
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

/**
 * Leaves `long` by `wide`, pointed at both ends, lying `turned` this way and that, radians, in two layers whose rows lean
 * `rows` radians to either side of upright. All of a leaf is in the light there is at its middle, so an edge is made of whole ones.
 */
export const leaves = (name: string, long: number, wide: number, turned: number, rows: number): EdgeKind => ({
  name,
  size: wide,
  fade: [2, 4],
  reach: /* glsl */ `
  vec3 leaf = leafAt(at, ${f(rows)}, vec2(${f(wide)}, ${f(long)}), ${f(turned)}, 0.0);
  if (leaf.z < 0.5) leaf = leafAt(at + ${f(0.37 * long)}, ${f(-rows)}, vec2(${f(wide)}, ${f(long)}), ${f(turned)}, 9.0);
  return leaf.xy * leaf.z;`,
});
/** GLSL: from a point to the middle of the leaf it is on (`xy`), and whether it is on one (`z`). */
const LEAVES = /* glsl */ `
#ifndef LEAVES
#define LEAVES
vec3 leafAt(vec2 at, float rows, vec2 size, float turned, float seed) {
  mat2 lean = mat2(cos(rows), sin(rows), -sin(rows), cos(rows));
  // As much room as the most turned of them takes up.
  vec2 room = vec2(max(size.x, size.y * sin(min(turned, 1.5))), size.y) * 1.02, on = at * lean, cell = floor(on / room);
  vec2 own = fract(sin(vec2(dot(cell, vec2(12.9898, 78.233)) + seed, dot(cell, vec2(39.346, 11.135)) + seed)) * 43758.5453);
  float turn = (own.x * 2.0 - 1.0) * turned;
  vec2 to = (cell + 0.5) * room - on, in_ = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * to / (size * (0.8 + 0.2 * own.y));
  // Some lie further out into the next shade than others, the way they point.
  vec2 out_ = vec2(-sin(turn), cos(turn)) * size.y * (own.y - 0.5) * 1.4;
  return vec3(lean * (to + out_), step(abs(in_.x), 0.5 - 2.0 * in_.y * in_.y));
}
#endif`;

/** Hair, fur, feathers: a number, or GLSL for one that is told it. */
export interface Locks {
  /** How wide a lock is at the root, and the longest it gets, in `at`'s units. */
  readonly wide: number;
  readonly long: number | string;
  /** How short the shortest is, as a share of the longest: under 1 is uneven. */
  readonly least: number | string;
  /** How far its sides wander, and GLSL for how the wandering goes on from one place to the next. */
  readonly bend: number | string;
  readonly wave: string;
  /** How many go round the head, or the body, and meet there: for `at.x` a count of locks from -half to half of them. Omitted: they just go on. */
  readonly around?: string;
  /** How far to the side a lock takes its light from, each its own way and none at its ends: the edge that runs along the hair is thin locks too. Omitted, such an edge is left plain. */
  readonly stray?: number | string;
  /** They ruffle, by the material's own `sway`. */
  readonly sways?: boolean;
  readonly fade: EdgeKind['fade'];
}

/**
 * Locks side by side and row under row, lying down +y, each with its own length and its tip bent its own way, so that
 * the edge of one patch of shade is never the same as the next one's. The one owner of hair and fur: the cat bus's tufts
 * (`world/entrance/catFur.ts`), every hairstyle and every pet's coat (`coat.ts`).
 */
export const locks = (name: string, { wide, long, least, bend, wave, around, stray, sways, fade }: Locks): EdgeKind => {
  const n = (value: number | string): string => (typeof value === 'string' ? value : f(value));
  const lock = around ? `mod(floor(across) + 0.5, ${around}) - 0.5` : 'floor(across)';
  return {
    name,
    size: wide,
    upright: true,
    fade,
    reach: /* glsl */ `
  float across = (at.x + ${n(bend)} * sin(${wave})) / ${f(wide)}, lock = ${lock};
  float down = at.y / (${n(long)} * 1.4) + fract(lock * 0.618), row = floor(down);
  vec2 own = fract(sin(vec2(dot(vec2(lock, row), vec2(12.9898, 78.233)), dot(vec2(lock, row), vec2(39.346, 11.135)))) * 43758.5453);
  float tip = 0.25 + 0.5 * own.x${sways ? ' + 0.12 * sin(sway * 2.7 + own.y * 6.28)' : ''};
  across = fract(across);
  float much = min(across / tip, (1.0 - across) / (1.0 - tip));${stray === undefined ? '' : `
  // Pointed at both ends, or a lock that only just catches the light is a little square.
  down -= row;
  much *= min(1.0, 6.0 * down * (1.0 - down));`}
  return vec2(${stray === undefined ? '0.0' : `${n(stray)} * (own.y > 0.5 ? 1.0 : -1.0) * (0.4 + 0.6 * own.x) * much`}, -${n(long)} * mix(${n(least)}, 1.0, own.y) * much);`,
  };
};

/** How big a crumb of snow is. */
const SNOW_CRUMB_METRES = 0.2;
/**
 * Bricks `wide` by twice that, in a herringbone: it suits a path going any way, and has no seam where two meet. They are
 * a height and no more: an edge of light goes straight through a stone, but reaches the gaps first, then the rounded
 * sides of the stones, then their tops.
 */
export const bricks = (name: string, wide: number): EdgeKind => ({
  name,
  size: wide,
  fade: BRICK_FADE,
  reach: 'return vec2(0.0);',
  height: /* glsl */ `
  return stoneHigh(brickAt(at / ${f(wide)}).z);`,
});
/** Slates `wide` by `tall` in level rows, each row half a slate along from the one below, no two quite alike. A height, as {@link bricks} are. */
export const slates = (name: string, wide: number, tall: number): EdgeKind => ({
  name,
  size: tall,
  fade: [6, 11],
  reach: 'return vec2(0.0);',
  height: /* glsl */ `
  float row = floor(at.y / ${f(tall)}), along = at.x / ${f(wide)} + 0.5 * row + 0.12 * sin(row * 5.3), slate = floor(along);
  float own = fract(sin(slate * 12.9898 + row * 78.233) * 43758.5453), next = fract(sin((slate + 1.0) * 12.9898 + row * 78.233) * 43758.5453);
  // Its sides lean a little, and its foot hangs a little lower or higher than its neighbour's.
  float in_ = along - slate, up = at.y / ${f(tall)} - row;
  float side = min(in_ - 0.09 * own * up, 1.0 - in_ + 0.09 * next * up) * ${f(wide / tall)}, foot = up - 0.14 * own;
  return stoneHigh(max(0.0, min(side, foot)));`,
});
/**
 * Boards `wide` across and `long`, side by side and none ending where the next does. A height, as {@link bricks} are: the gaps are
 * the lowest, then the grain and the ends, and no two boards are quite level, so an edge of light has one of them and not the next.
 */
export const boards = (name: string, wide: number, long: number): EdgeKind => ({
  name,
  size: wide,
  fade: BOARD_FADE,
  reach: 'return vec2(0.0);',
  height: /* glsl */ `
  float row = floor(at.y / ${f(wide)}), up = at.y - row * ${f(wide)};
  float along = at.x / ${f(long)} + fract(sin(row * 12.9898) * 43758.5453), board = floor(along);
  float own = fract(sin(row * 78.233 + board * 39.346) * 43758.5453), end = (along - board) * ${f(long)};
  float gap = min(min(up, ${f(wide)} - up), min(end, ${f(long)} - end));
  edgeBoard = vec2(smoothstep(0.016, 0.006, gap), step(0.78, own));
  // Long lines that wander a little, close on one side of a board and wide on the other.
  float line = up + 0.012 * sin(at.x * 1.9 + own * 20.0) + 0.005 * sin(at.x * 5.3 + own * 50.0);
  float grain = smoothstep(0.55, 0.95, sin(line * line * ${f(9 / wide / wide)} * (1.6 + own) + own * 30.0));
  return min(smoothstep(0.004, 0.03, gap), 1.0 - 0.42 * grain - 0.22 * smoothstep(0.1, 0.0, min(end, ${f(long)} - end)) - 0.2 * own);`,
});
/** Rounded blocks `wide` by `tall`, bonded, each its own height. A height, as {@link bricks} are. */
export const courses = (name: string, wide: number, tall: number): EdgeKind => ({
  name,
  size: tall,
  fade: BOARD_FADE,
  reach: 'return vec2(0.0);',
  height: /* glsl */ `
  float row = floor(at.y / ${f(tall)}), along = at.x / ${f(wide)} + 0.5 * mod(row, 2.0), block = floor(along);
  float own = fract(sin(row * 78.233 + block * 39.346) * 43758.5453);
  // Its corners are round: how far in from its side, in heights.
  vec2 in_ = 0.5 * vec2(${f(wide / tall)}, 1.0) - abs((vec2(along - block, at.y / ${f(tall)} - row) - 0.5) * vec2(${f(wide / tall)}, 1.0));
  vec2 round_ = max(vec2(0.2) - in_, vec2(0.0));
  float side = min(min(in_.x, in_.y), 0.2 - length(round_));
  edgeBoard = vec2(smoothstep(0.07, 0.03, side), step(0.7, own));
  return stoneHigh(max(side - 0.02, 0.0)) * (1.0 - 0.15 * own);`,
});
/** GLSL: how high a stone is, 0 in the gap to 1 on top, `in_` from its side in stones' widths. */
const STONES = /* glsl */ `
#ifndef STONES
#define STONES
float stoneHigh(float in_) { return 0.55 * smoothstep(0.02, 0.07, in_) + 0.3 * smoothstep(0.05, 0.2, in_) + 0.15 * smoothstep(0.15, 0.5, in_); }
#endif`;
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
export const LEAF_EDGE = leaves('leaf', 0.46, 0.23, 1.5, 0.5);
export const NEEDLE_EDGE = leaves('needle', 0.42, 0.07, 0.25, 0.6);
export const SLATE_EDGE = slates('slate', 0.62, 0.42);
export const BOARD_EDGE = boards('boards', 0.23, 2.6);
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

/** How far each way a shadow is asked for again to make its edge wide enough for a stone's height to show in it, metres. */
const SOFT = 0.07;
/** How much sooner the bottom of a gap goes dark than the top of a stone, of all there is between light and shadow. */
const GAP = 0.6;

export interface RaggedEdges {
  /**
   * GLSL for where a point is on the surface, metres, a `vec2`. It may use `vMapUv` (a material with a map) and
   * `edgeAt`, the vertex's position in the mesh's own space. For the ground, the world; for what moves, itself.
   */
  readonly at?: string;
  /**
   * In place of `at`, for what has sides, metres on the thing itself, so that it stays stuck to it however it is moved,
   * turned, stretched or instanced: `slopes`, flat ones, each with its x level and its y up it; or `crowns`, round, seen from
   * whichever of six ways it faces most, with y up. Or `coat`, hair and fur, whose way down the thing is written on its
   * corners (`coat.ts`): there `at` is in locks, round it and along.
   */
  readonly on?: 'slopes' | 'crowns' | 'coat';
  /** GLSL for 0..1: how much of it there is here. A painted face has none. */
  readonly share?: string;
  readonly kind: EdgeKind;
  /** A second kind that takes over as `share`, GLSL for 0..1, goes up: snow over grass. */
  readonly over?: { readonly kind: EdgeKind; readonly share: string };
  /** Whether the edges of the sun's shadows have it too. */
  readonly shadows?: boolean;
  /**
   * How far behind the first row of the pattern a second one stands at a shadow's edge, metres. For a surface whose shadow
   * is two of its colours down from the open: each row is one. Asks for the shadow twice.
   */
  readonly rows?: number;
  /** Shadows and lamps fall on it as on stones, whose `edgeHeight` the material works out itself, whatever `kind` its edges are. */
  readonly stones?: boolean;
  /** The most the light may change by over a piece's reach, in N·L: for a surface that curves away within one, whose slope just here says nothing of there. Two of them: the most darker, and the most lighter. */
  readonly most?: number | readonly [darker: number, lighter: number];
  /** Seconds of a breeze of its own, for a `reach` that asks for `sway`. */
  readonly sway?: { value: number };
}

/** For `on`: a vertex's place in metres on the thing it is of, which way it faces there, and a start of its own for each thing. */
const OWN_PLACE = /* glsl */ `#include <begin_vertex>
{
  mat4 whole = modelMatrix;
#ifdef USE_INSTANCING
  whole = modelMatrix * instanceMatrix;
#endif
  edgeAt = position * vec3(length(whole[0].xyz), length(whole[1].xyz), length(whole[2].xyz));
  edgeOut = normal;
  edgeOwn = fract(whole[3].xz * 3.7) * 8.0;
}`;
/** GLSL for the two ways along the surface, `across` and `upward`. */
const WAYS = {
  slopes: /* glsl */ `vec3 across = normalize(cross(vec3(0.0, 1.0, 1e-4), edgeOut)), upward = normalize(cross(edgeOut, across));`,
  coat: '',
  crowns: /* glsl */ `vec3 most = abs(edgeOut), across = most.x > max(most.y, most.z) ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), upward = most.y > max(most.x, most.z) ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);`,
} as const;


/**
 * Gives `material`'s edges a pattern. Chains with any `onBeforeCompile` it has, so call it after those. From
 * `#include <map_fragment>` on, a shader has `shifted(value)`: the value asked for that way off; `edgePlace`, which is `at`; and
 * `edgePixel`, the metres a pixel covers.
 */
export function raggedEdges(material: MeshToonMaterial, { at = '', on, kind, share: part, over, shadows = true, rows = 0, stones = false, most, sway }: RaggedEdges): void {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const shaped = kind.height !== undefined;
  const relief = shaped || stones;
  const kinds = over ? [kind, over.kind] : [kind];
  const bends = kinds.some((one) => one.bends);
  const reaches = kinds.map(({ reach }, i) => `vec2 edgeReach${i}(vec2 at) {${reach}\n}`).join('\n');
  const height = shaped ? `float edgeShape(vec2 at) {${kind.height}\n}` : '';
  // Worked out only where there is any of it to see: it is most of what a lawn or a crown far off would cost.
  const seen = ({ size, fade, upright }: EdgeKind, i: number, share: string): string =>
    `much = ${share} * smoothstep(${f(fade[0])}, ${f(fade[1])}, ${f(size)} / ${upright ? 'max(length(vec2(right.x, up.x)) * edgeDense, 1e-6)' : 'edgePage'});
          if (much > 0.0) off += edgeReach${i}(edgePlace) * much;`;
  const coat = on === 'coat';
  const own = on !== undefined || at.includes('edgeAt');
  const nl = 'float dotNL = dot( normal, lightDirection );';
  const toon = ShaderChunk.gradientmap_pars_fragment;
  if (!toon.includes(nl)) throw new Error('raggedEdges: three.js no longer asks how a surface faces the light the same way');

  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms['edgeDense'] = {
      get value() {
        return renderer.getPixelRatio();
      },
    };
    if (sway) shader.uniforms['sway'] = sway;
    if (bends) Object.assign(shader.uniforms, { lawnGusts: lawnWind.gusts, lawnWay: lawnWind.way, lawnClock: lawnWind.clock });
    if (own) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 edgeAt;')
        .replace('#include <begin_vertex>', coat ? COAT_PLACE : on ? OWN_PLACE : '#include <begin_vertex>\nedgeAt = position;');
      if (coat) shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${COAT_VERTEX}`);
      else if (on) shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 edgeOut;\nvarying vec2 edgeOwn;');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <gradientmap_pars_fragment>',
        /* glsl */ `${own ? 'varying vec3 edgeAt;' : ''}
${coat ? COAT_FRAGMENT : on ? 'varying vec3 edgeOut;\nvarying vec2 edgeOwn;' : ''}
/** How far off to ask, in pixels. */
vec2 edgeShift, edgeSecond, edgePlace;
#define EDGES
${on ? '#define EDGES_ON_SIDES' : ''}
${relief ? `// How open to the sun a stone is that a soft \`seen\` of it is: where some is and some is not, the deeper it is the less.
#define edgeStones(seen, strong) edgeRelief(clamp(1.0 - (1.0 - (seen)) / (strong), 0.0, 1.0))
float edgeRelief(float open);` : ''}
float edgePixel;
/** Pixels drawn to each of the page's own, and the metres one of those covers: patterns fade by how big they look, not by how finely they are drawn. */
uniform float edgeDense;
float edgePage;
/** How high the surface's own shape is here, 0 to 1. */
float edgeHeight = 1.0;
/** How much there is to see of that shape: with none, all of this is left out but the steps of light. */
float edgeMuch = 0.0;
/** On boards and blocks: 1 in a gap, and 1 on one of the few that are a little darker. */
vec2 edgeBoard = vec2(0.0);
const vec3 edgeLean = vec3(0.0);
float shifted(float value) { return value + dot(edgeShift, vec2(dFdx(value), dFdy(value))); }
vec3 shifted(vec3 value) { return value + dFdx(value) * edgeShift.x + dFdy(value) * edgeShift.y; }
vec4 second(vec4 value) { return value + dFdx(value) * edgeSecond.x + dFdy(value) * edgeSecond.y; }
mat2 edgeToPixels;
vec4 aside(vec4 value, vec2 metres) { vec2 by = edgeToPixels * metres; return value + dFdx(value) * by.x + dFdy(value) * by.y; }
${most === undefined ? '#define ragged(value) shifted(value)' : `float ragged(float value) { return value + clamp( shifted(value) - value, -${f(typeof most === 'number' ? most : most[0])}, ${f(typeof most === 'number' ? most : most[1])} ); }`}
${sway ? 'uniform float sway;' : ''}
vec4 shifted(vec4 value) { return value + dFdx(value) * edgeShift.x + dFdy(value) * edgeShift.y; }
${bends ? BLOWN : ''}
${STRANDS}
${CRUMBS}
${LEAVES}
${BRICKS}
${STONES}
${reaches}
${height}
${relief ? `float edgeRelief(float open) { return open - ${f(GAP)} * (1.0 - edgeHeight) * min(1.0, 5.0 * open * (1.0 - open)); }` : ''}
${toon.replace(nl, `float dotNL = ragged( dot( normal, lightDirection ) );`)}`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `{
          ${coat ? COAT_WAYS : on ? `${WAYS[on]}
          edgePlace = vec2(dot(edgeAt, across), dot(edgeAt, upward)) + edgeOwn;
          // Of the place, not of the way it is looked at, which changes from one pixel to the next where two sides meet.
          vec3 toRight = dFdx(edgeAt), toUp = dFdy(edgeAt);
          vec2 right = vec2(dot(toRight, across), dot(toRight, upward)), up = vec2(dot(toUp, across), dot(toUp, upward));` : `edgePlace = ${at};
          vec2 right = dFdx(edgePlace), up = dFdy(edgePlace);`}
          float turn = right.x * up.y - right.y * up.x;
          edgePixel = max(sqrt(max(dot(right, right), dot(up, up))), 1e-6);
          edgePage = edgePixel * edgeDense;
          vec2 off = vec2(0.0);
          float much, share = ${over ? `clamp(${over.share}, 0.0, 1.0)` : '0.0'};
          ${seen(kind, 0, coat ? `step(0.5, coatCut.x) * fair${part ? ` * (${part})` : ''}` : '(1.0 - share)')}
          ${over ? seen(over.kind, 1, 'share') : ''}
          mat2 toPixels = mat2(up.y, -right.y, -up.x, right.x) / (abs(turn) < 1e-9 ? 1e-9 : turn);
          edgeToPixels = toPixels;
          edgeShift = toPixels * off;
          ${rows ? `edgeSecond = toPixels * (off * 0.8 - vec2(0.0, ${f(rows)}));` : ''}
          ${shaped ? `edgeMuch = smoothstep(${f(kind.fade[0])}, ${f(kind.fade[1])}, ${f(kind.size)} / edgePage);
          if (edgeMuch > 0.0) edgeHeight = mix(1.0, edgeShape(edgePlace), edgeMuch);` : ''}
        }
        #include <map_fragment>`,
      );
    if (shadows) {
      const asked = /getShadow\( (directionalShadowMap\[ i \][^?]*?) vDirectionalShadowCoord\[ i \] \)/;
      const chunk = ShaderChunk.lights_fragment_begin;
      if (!asked.test(chunk)) throw new Error('raggedEdges: three.js no longer asks for the sun’s shadow the same way');
      const at_ = (moved: string, rest: string, more = ''): string => `getShadow( ${rest} ${moved}( vDirectionalShadowCoord[ i ]${more} ) )`;
      const strong = 'directionalLightShadow.shadowIntensity';
      const open = (asked_: string): string => `oneShade( clamp( 1.0 - ( 1.0 - ${asked_} ) / ${strong}, 0.0, 1.0 ) )`;
      const own = (rest: string): string =>
        relief
          ? `( edgeMuch > 0.0 ? edgeStones( 0.25 * ( ${[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => at_('aside', rest, `, vec2( ${f(x! * SOFT)}, ${f(y! * SOFT)} )`)).join(' + ')} ), ${strong} ) : ${open(at_('', rest))} )`
          : rows ? `0.5 * ( ${open(at_('shifted', rest))} + ${open(at_('second', rest))} )` : open(at_('shifted', rest));
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_begin>',
        chunk
          .replace(asked, (_, rest: string) => own(rest))
          .replace(/oneShade\(\s*clamp\(\s*1\.0\s*-\s*\(\s*1\.0\s*-\s*sunOpen\s*\)\s*\/\s*oneStrong,\s*0\.0,\s*1\.0\s*\)\s*\)/, 'sunOpen'),
      );
    }
  };
  material.customProgramCacheKey = () => `${key} ragged ${kinds.map(({ name }) => name).join('+')} ${at} ${on} ${over?.share ?? ''} ${shadows} ${rows} ${stones} ${most} ${sway !== undefined} ${part ?? ''}`;
}
