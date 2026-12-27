import { Color, Matrix3, Vector2, Vector3, type MeshToonMaterial } from 'three';
import { PALETTE } from '../core/palette';
import { ANCHORS_BY_ID } from './anchors';
import { vec3 } from './lyingSnow';
import { terrainHeight, tiltToSphere } from './terrain';

/**
 * **The Water Fight's mown lawn, painted on the ground**: the grass itself is
 * another colour inside the plot. It used to be a slab lying on the ground, up
 * to 13 cm over the path along the plot's edge and up to 12 cm under the grass
 * elsewhere (Jim, 27 Dec 2026: paths *"sometimes visually get put under the
 * ground a little"*). Painted, it has no height to get wrong: every path is over it.
 *
 * `material` is the ground's, whose texture repeats every `tileMetres`. Call it
 * after `snowSettlesOn`, so that snow settles on this grass too. The lawn's
 * corners, world `[x, z]`, are left in the material's `userData.mownLawn`: there is no mesh to read them off.
 */
export function mowsLawn(material: MeshToonMaterial, tileMetres: number): void {
  const { position, footprint } = ANCHORS_BY_ID.waterFight;
  if (footprint.kind !== 'rect') return;
  const middle = new Vector2(position[0], position[1]);
  const half = new Vector2(footprint.halfX, footprint.halfZ);
  const onto = ontoPlot(position[0], position[1]);
  const back = onto.clone().invert();
  material.userData['mownLawn'] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => {
    const corner = new Vector3(x! * half.x, z! * half.y, 0).applyMatrix3(back);
    return [middle.x + corner.x, middle.y + corner.y];
  });

  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms['lawnMiddle'] = { value: middle };
    shader.uniforms['lawnHalf'] = { value: half };
    shader.uniforms['ontoLawn'] = { value: onto };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 lawnMiddle, lawnHalf;\nuniform mat3 ontoLawn;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          vec2 over = abs((ontoLawn * vec3(vMapUv * ${tileMetres.toFixed(3)} - lawnMiddle, 0.0)).xy) - lawnHalf;
          float outside = max(over.x, over.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, ${vec3(new Color(PALETTE.grassLight))}, clamp(0.5 - outside / fwidth(outside), 0.0, 1.0));
        }`,
      );
  };
  material.customProgramCacheKey = () => `${key} mown`;
}

/**
 * From metres of world `x`, `z` off the plot's middle to the plot's own, along
 * the ground: the plot leans with the planet, so the two differ by its tilt.
 * The planet's bend across the plot moves an edge 5 cm, which this leaves out.
 */
function ontoPlot(x: number, z: number): Matrix3 {
  const frame = tiltToSphere(x, terrainHeight(x, z), z);
  const [along, up, across] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((axis) => axis.applyQuaternion(frame)) as [Vector3, Vector3, Vector3]; // flat-ok: the plot frame's own axes, turned into the world
  const row = (axis: Vector3): [number, number] => [axis.x - (axis.y * up.x) / up.y, axis.z - (axis.y * up.z) / up.y];
  const [a, b] = row(along);
  const [c, d] = row(across);
  return new Matrix3(a, b, 0, c, d, 0, 0, 0, 1);
}
