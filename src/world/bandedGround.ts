import type { MeshToonMaterial } from 'three';
import { groundLook } from '../art/style/materials';
import { GRASS_EDGE, raggedEdges, SAND_EDGE, SNOW_EDGE } from '../art/style/raggedEdges';
import { CAMERA_YAW_DEGREES } from '../core/constants';
import { isChristmas } from '../core/season';

/**
 * **An experiment: the ground outdoors in flat bands, with edges like the ground they are on** (Jim, 31 December 2026).
 * The light's own bands are the toys' (`materials.ts`'s `outdoorGround`); the light side and dark side painted on every
 * hill (`Garden.ts`'s `grassColour`) are cut into bands here. The edges are `art/style/raggedEdges.ts`'s.
 */
/** The painted light, as a share of plain grass: where its bands begin, how far apart they are, the last of them, and the brightness of the first and from each to the next. */
const PAINT = { from: 0.62, apart: 0.22, last: 3, first: 0.7, step: 0.19 } as const;

const ragged = groundLook === 'grass' || groundLook === 'grass-bands';
const shadows = groundLook === 'grass';
const f = (n: number): string => n.toFixed(4);

/** The lawn's `material`, whose texture repeats every `tileMetres` and whose vertex colours are `plain` where nothing shades it. Call it last. */
export function bandsLawn(material: MeshToonMaterial, tileMetres: number, plain: { readonly r: number; readonly g: number; readonly b: number }): void {
  if (!ragged && groundLook !== 'crisp') return;
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replaceAll('vColor.g', 'lawnPaint.g').replace(
      '#include <color_fragment>',
      /* glsl */ `float paint = (vColor.g / ${f(plain.g)} - ${f(PAINT.from)}) / ${f(PAINT.apart)}, paintEdge = max(fwidth(paint), 1e-6);
      ${ragged ? 'paint = shifted(paint);' : ''}
      float nearest = floor(paint + 0.5);
      paint = clamp(nearest - 0.5 + clamp((paint - nearest) / paintEdge, -0.5, 0.5), 0.0, ${f(PAINT.last)});
      vec3 lawnPaint = vec3(${f(plain.r)}, ${f(plain.g)}, ${f(plain.b)}) * (${f(PAINT.first)} + ${f(PAINT.step)} * paint);
      diffuseColor.rgb *= lawnPaint;`,
    );
  };
  material.customProgramCacheKey = () => `${key} banded ${ragged}`;
  if (!ragged) return;
  // Blades stand up the screen, as she sees the park.
  const yaw = (CAMERA_YAW_DEGREES * Math.PI) / 180;
  const [sin, cos] = [f(Math.sin(yaw)), f(Math.cos(yaw))];
  const at = `mat2(${cos}, -${sin}, -${sin}, -${cos}) * (vMapUv * ${f(tileMetres)})`;
  raggedEdges(material, isChristmas() ? { at, kind: SNOW_EDGE, shadows } : { at, kind: GRASS_EDGE, over: { kind: SNOW_EDGE, share: 'smoothstep(0.25, 0.6, lyingSnow)' }, shadows });
}

/** Sandy or gravelly ground, whose texture repeats every `tileMetres`: only shadows have edges there. */
export function grainsGround<T extends MeshToonMaterial>(material: T, tileMetres: number): T {
  if (shadows) raggedEdges(material, { at: `vMapUv * ${f(tileMetres)}`, kind: SAND_EDGE });
  return material;
}
