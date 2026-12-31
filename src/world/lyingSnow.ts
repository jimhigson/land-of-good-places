import { type BufferGeometry, Color, type Mesh, type MeshToonMaterial } from 'three';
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

/** Soft round patches, 0..1, about a metre across: one number at each corner of a square, blended between them. */
export const DRIFTS = /* glsl */ `
uniform float lyingSnow;
float driftAt(vec2 corner) { return fract(sin(dot(mod(corner, 512.0), vec2(12.9898, 78.233))) * 43758.5453); }
float drift(vec2 at) {
  vec2 corner = floor(at), in_ = at - corner;
  in_ *= in_ * (3.0 - 2.0 * in_);
  return mix(
    mix(driftAt(corner), driftAt(corner + vec2(1.0, 0.0)), in_.x),
    mix(driftAt(corner + vec2(0.0, 1.0)), driftAt(corner + 1.0), in_.x), in_.y);
}`;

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
          float late = smoothstep(0.24, 0.76, 0.6 * drift(at * 1.05) + 0.32 * drift(at * 2.0 + 7.0) + 0.08 * fine);
          late = late * 0.88;
          // Drifts, bluer in the hollows between, and here and there a tuft of the darkest blades.
          float hollow = drift(at * 0.42 + 21.0);
          vec3 snow = mix(${vec3(SNOW)}, ${vec3(SHADE)}, 0.7 * hollow) * 1.9 * (vColor.g / ${GRASS.g.toFixed(4)});
          float tuft = (1.0 - smoothstep(0.35, 0.6, sampledDiffuseColor.g / ${GRASS.g.toFixed(4)})) * smoothstep(0.62, 0.75, drift(at * 1.9 + 40.0));
          snow = mix(snow, diffuseColor.rgb, 0.7 * tuft);
          // First, and last, a thin dusting among the blades; the patches thicken out of it.
          float dusting = 0.24 * smoothstep(0.0, 0.3, lyingSnow) * smoothstep(0.1, 0.9, drift(at * 13.0 + 11.0) * 0.5 + fine * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, snow, max(dusting, smoothstep(late, late + 0.12, lyingSnow)));
        }`,
      );
  };
  material.customProgramCacheKey = () => 'lawn-under-snow';
}
