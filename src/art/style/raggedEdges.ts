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
  /** How big its pieces are, metres: a strand's width, a crumb's. What it fades by. */
  readonly size: number;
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

/** Loose round crumbs `size` across, thrown up to `throw_`, on an edge that wanders by `drift` over a few of them. They keep still. */
export const crumbs = (name: string, size: number, throw_: number, drift: number): EdgeKind => ({
  name,
  size,
  fade: [1.5, 3.5],
  reach: /* glsl */ `
  vec2 in_ = at / ${f(size)}, crumb = floor(in_);
  vec2 own = fract(sin(vec2(dot(crumb, vec2(12.9898, 78.233)), dot(crumb, vec2(39.346, 11.135)))) * 43758.5453);
  vec2 slow = in_ * 0.55;
  vec2 wander = vec2(sin(slow.y + 1.7 * sin(slow.x * 0.7)), sin(slow.x * 1.1 + 1.7 * sin(slow.y * 0.6)));
  return wander * ${f(drift)} + (own * 2.0 - 1.0) * ${f(throw_)} * step(length(in_ - crumb - 0.5 - (own.yx - 0.5) * 0.35), 0.18 + 0.24 * own.x);`,
});

export const GRASS_EDGE = strands('grass', 0.24, 0.85);
export const SNOW_EDGE = crumbs('snow', 0.2, 0.34, 0.15);
export const SAND_EDGE = crumbs('sand', 0.11, 0.17, 0.04);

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
  /** The most the light may change by over a piece's reach, in N·L: for a surface that curves away within one, whose slope just here says nothing of there. */
  readonly most?: number;
}

/**
 * Gives `material`'s edges a pattern. Chains with any `onBeforeCompile` it has, so call it after those. From
 * `#include <color_fragment>` on, a shader has `edgeShift` and `shifted(value)`: the value asked for that way off.
 */
export function raggedEdges(material: MeshToonMaterial, { at, kind, over, sway = breezeClock, shadows = true, most = 2 }: RaggedEdges): void {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const kinds = over ? [kind, over.kind] : [kind];
  const reaches = kinds.map(({ reach }, i) => `vec2 edgeReach${i}(vec2 at, float sway) {${reach}\n}`).join('\n');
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
vec2 edgeShift;
float shifted(float value) { return value + dot(edgeShift, vec2(dFdx(value), dFdy(value))); }
vec4 shifted(vec4 value) { return value + dFdx(value) * edgeShift.x + dFdy(value) * edgeShift.y; }
${reaches}
${toon.replace(nl, `float facing = dot( normal, lightDirection ), dotNL = facing + clamp( shifted( facing ) - facing, -${f(most)}, ${f(most)} );`)}`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `{
          vec2 edgePlace = ${at};
          vec2 right = dFdx(edgePlace), up = dFdy(edgePlace);
          float turn = right.x * up.y - right.y * up.x;
          float edgePixel = max(sqrt(max(dot(right, right), dot(up, up))), 1e-6);
          vec2 off = ${seen(kind, 0)};
          ${over ? `off = mix(off, ${seen(over.kind, 1)}, ${over.share});` : ''}
          edgeShift = vec2(up.y * off.x - up.x * off.y, right.x * off.y - right.y * off.x) / (abs(turn) < 1e-9 ? 1e-9 : turn);
        }
        #include <map_fragment>`,
      );
    if (shadows) {
      const asks = 'vDirectionalShadowCoord[ i ]';
      if (!ShaderChunk.lights_fragment_begin.includes(asks)) throw new Error('raggedEdges: three.js no longer asks for the sun’s shadow the same way');
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_begin>',
        ShaderChunk.lights_fragment_begin.replaceAll(asks, `shifted( ${asks} )`),
      );
    }
  };
  material.customProgramCacheKey = () => `${key} ragged ${kinds.map(({ name }) => name).join('+')} ${at} ${over?.share ?? ''} ${shadows} ${most}`;
}
