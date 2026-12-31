import { BufferAttribute, type BufferGeometry, Color, type Mesh, type MeshToonMaterial } from 'three';
import { groundLook } from '../art/style/materials';
import { PALETTE } from '../core/palette';
import { isChristmas } from '../core/season';

/**
 * **The snow that lies on the ground**, for everything that whitens under it:
 * how much there is, 0..1, as `Weather.mix.lying` has it (`World` copies it
 * here). At Christmas there is always all of it.
 *
 * The lawn has a texture and is whitened in patches by its own shader, the same
 * one whether snow lies or not ({@link snowSettlesOn}); ground of one plain
 * colour has only that colour changed ({@link whitens}).
 */
export const lyingSnow = { value: isChristmas() ? 1 : 0 };

/** How much snow is falling, 0..1, as `Weather.mix.snow` has it: copied here with {@link lyingSnow}. */
export const fallingSnow = { value: isChristmas() ? 1 : 0 };

/** Falling or lying, there is snow to play with from this much of it: a third of a full fall, when the lawn has gone patchy white. */
const ENOUGH_TO_PLAY = 0.3;

/** **Is there snow about?** Falling or lying on the grass: the one owner of the question for anybody who wants some. */
export function snowAbout(): boolean {
  return Math.max(lyingSnow.value, fallingSnow.value) >= ENOUGH_TO_PLAY;
}

const SNOW = /* @__PURE__ */ new Color(PALETTE.snow);
const SHADE = /* @__PURE__ */ new Color(PALETTE.snowShade);
const GRASS = /* @__PURE__ */ new Color(PALETTE.grass);

/** Has ground of one plain colour whiten: it is drawn as snowy as it is now, `most` of the way at the most. */
export function whitens(ground: Mesh<BufferGeometry, MeshToonMaterial>, most = 1): void {
  const bare = ground.material.color.clone();
  ground.onBeforeRender = () => {
    ground.material.color.copy(bare).lerp(SNOW, lyingSnow.value * most);
  };
}

/** A light fall on a path's kerb, so the white does not stop dead at the paving. The Christmas park's kerbs are bare. */
export function dustsKerb(kerb: Mesh<BufferGeometry, MeshToonMaterial>): void {
  if (!isChristmas()) whitens(kerb, 0.6);
}

/** A colour as GLSL. */
export const vec3 = ({ r, g, b }: Readonly<Color>): string => `vec3(${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)})`;

/**
 * **How much snow lies at a place on the ground: the one owner, for the lawn
 * and for the paths**, whichever way they are drawn. `snowLies` answers 0 to 1
 * for a place in metres and for how much is left there, `lyingSnow` itself or
 * less: the same drifts, so one runs on over the edge of a path.
 *
 * `drift` is soft round patches, 0..1, about a metre across: one number at each
 * corner of a square, blended between them.
 */
export const DRIFTS = /* glsl */ `
uniform float lyingSnow;
float driftAt(vec2 corner) { return fract(sin(dot(mod(corner, 512.0), vec2(12.9898, 78.233))) * 43758.5453); }
float drift(vec2 at) {
  vec2 corner = floor(at), in_ = at - corner;
  in_ *= in_ * (3.0 - 2.0 * in_);
  return mix(
    mix(driftAt(corner), driftAt(corner + vec2(1.0, 0.0)), in_.x),
    mix(driftAt(corner + vec2(0.0, 1.0)), driftAt(corner + 1.0), in_.x), in_.y);
}
float snowLate(vec2 at) { return 0.88 * smoothstep(0.24, 0.76, 0.6 * drift(at * 1.05) + 0.32 * drift(at * 2.0 + 7.0) + 0.08 * drift(at * 3.7 + 3.0)); }
float snowLies(vec2 at, float left) {
  float late = snowLate(at);
  return smoothstep(late, late + 0.12, left);
}
/** How much is left on paving so \`trodden\` (\`snowDriftsOn\`). */
float snowLeft(vec2 trodden) { return min(1.0, trodden.y * mix(0.5, 0.08, smoothstep(0.0, 0.8, trodden.x))) * (lyingSnow - 0.3) / 0.7; }
/** What it is painted, on ground that throws back light as grass does: bluer in the hollows. */
vec3 snowPaint(vec2 at) { return mix(${vec3(SNOW)}, ${vec3(SHADE)}, 0.7 * drift(at * 0.42 + 21.0)) * 1.9; }`;

/**
 * Lets snow settle on the lawn's `material`, which has a texture and vertex
 * colours: it comes in patches that grow until they meet, and melts back the
 * same way. The darkest blades still poke through.
 */
export function snowSettlesOn(material: MeshToonMaterial, tileMetres: number): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms['lyingSnow'] = lyingSnow;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${DRIFTS}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        if (lyingSnow > 0.0) {
          vec2 at = vMapUv * ${tileMetres.toFixed(3)};
          float fine = drift(at * 3.7 + 3.0);
          vec3 snow = snowPaint(at) * (vColor.g / ${GRASS.g.toFixed(4)});
          // Here and there a tuft of the darkest blades.
          float tuft = (1.0 - smoothstep(0.35, 0.6, sampledDiffuseColor.g / ${GRASS.g.toFixed(4)})) * smoothstep(0.62, 0.75, drift(at * 1.9 + 40.0));
          snow = mix(snow, diffuseColor.rgb, 0.7 * tuft);
          // First, and last, a thin dusting among the blades; the patches thicken out of it.
          float dusting = 0.24 * smoothstep(0.0, 0.3, lyingSnow) * smoothstep(0.1, 0.9, drift(at * 13.0 + 11.0) * 0.5 + fine * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, snow, max(dusting, snowLies(at, lyingSnow)));
        }`,
      );
  };
  material.customProgramCacheKey = () => 'lawn-under-snow';
}

/**
 * Lets a little snow lie on the paving: Jim, 31 December 2026, *"yes, but make
 * still mostly clear since they have more footfall"*. It drifts against the kerbs,
 * with a few patches further in; feet keep the middle clear. `trodden` says of a
 * point how far in from the kerb it is, metres, and how few go there: 0 at a door,
 * 1 on any path, more where nobody does. Paving with no such numbers stays bare.
 * It is the last to whiten and the first to clear.
 */
export function snowDriftsOn({ geometry, material }: Mesh<BufferGeometry, MeshToonMaterial>, trodden: (x: number, z: number) => readonly [number, number]): void {
  const at = geometry.getAttribute('position');
  geometry.setAttribute('trodden', new BufferAttribute(Float32Array.from(Array.from({ length: at.count }, (_, i) => trodden(at.getX(i), at.getZ(i))).flat()), 2));
  if (groundLook !== 'blended') {
    // `bandedGround.ts` draws it, in the snow's own flat colours.
    const before = material.onBeforeCompile;
    material.defines = { ...material.defines, PATH_SNOW: '' };
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 trodden;\nvarying vec2 pathTrodden;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\npathTrodden = trodden;');
    };
    return;
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms['lyingSnow'] = lyingSnow;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 trodden;\nvarying vec4 paved;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\npaved = vec4(position.xz, trodden);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 paved;${DRIFTS}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        if (lyingSnow > 0.3) diffuseColor.rgb = mix(diffuseColor.rgb, snowPaint(paved.xy), snowLies(paved.xy, snowLeft(paved.zw)));`,
      );
  };
  material.customProgramCacheKey = () => 'path-under-snow';
}
