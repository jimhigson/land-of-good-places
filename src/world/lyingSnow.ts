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

const SNOW = /* @__PURE__ */ new Color(PALETTE.snow);
const GRASS = /* @__PURE__ */ new Color(PALETTE.grass);
/** The lawn as it is seen: its texture and its own tint are both the grass's green. */
const LAWN = /* @__PURE__ */ new Color(PALETTE.grass).multiply(GRASS);
const PRINT = /* @__PURE__ */ new Color(PALETTE.snowPrint);

/** Has plain grass whiten: `ground` is drawn as snowy as it is now. */
export function whitens(ground: Mesh<BufferGeometry, MeshToonMaterial>): void {
  ground.onBeforeRender = () => {
    ground.material.color.copy(GRASS).lerp(SNOW, lyingSnow.value);
  };
}

/** A footprint's: trodden snow while it lies thick, and the grass showing through first where it is thin. */
export function printColour(out: Color): Color {
  return out.copy(LAWN).lerp(PRINT, Math.min(1, Math.max(0, (lyingSnow.value - 0.45) / 0.45)));
}

const vec3 = ({ r, g, b }: Readonly<Color>): string => `vec3(${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)})`;

/**
 * Lets snow settle on the lawn's `material`, which has a texture and vertex
 * colours: it comes in patches that grow until they meet, and melts back the
 * same way. The darkest blades still poke through.
 */
export function snowSettlesOn(material: MeshToonMaterial, tileMetres: number): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms['lyingSnow'] = lyingSnow;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float lyingSnow;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        if (lyingSnow > 0.0) {
          vec2 at = vMapUv * ${tileMetres.toFixed(3)};
          float late = 0.5
            + 0.2 * sin(at.x * 0.83 + 1.9 * sin(at.y * 0.37 + 0.6))
            + 0.17 * sin(at.y * 1.07 + 1.6 * sin(at.x * 0.53))
            + 0.13 * sin((at.x + at.y) * 2.3 + 1.4 * sin(at.y * 1.7 - at.x * 0.9));
          float blade = 1.0 - smoothstep(0.55, 0.95, sampledDiffuseColor.g / ${GRASS.g.toFixed(4)});
          late = clamp(late + 0.25 * blade, 0.0, 1.0) * 0.72;
          vec3 snow = ${vec3(SNOW)} * 1.15 * (vColor.g / ${GRASS.g.toFixed(4)});
          snow *= mix(vec3(1.0), vec3(0.8, 0.88, 0.95), 0.6 * blade);
          diffuseColor.rgb = mix(diffuseColor.rgb, snow, smoothstep(late, late + 0.28, lyingSnow));
        }`,
      );
  };
  material.customProgramCacheKey = () => 'lawn-under-snow';
}
