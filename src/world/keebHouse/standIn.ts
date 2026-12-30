import { Bone, BufferGeometry, DataTexture, Float32BufferAttribute, Group, Skeleton, SkinnedMesh, SRGBColorSpace, Uint16BufferAttribute } from 'three';
import { toonMaterial } from '../../art/style/materials';
import { MORPH_COUNTS } from '../../minigames/keebKerb/mouth';

/**
 * **Keeb-Kerb's shaders, without Keeb-Kerb.** His body is fetched only when she
 * comes near his house (`host.ts`), so the park's warm-up behind the cover
 * (`boot/shaderWarmup.ts`) could not make his shaders, and she waited for them
 * on the walk to his door. This is one point, never shown, that asks for the
 * same: skinned and painted at the corners, with as many morphs as his ears and
 * his body have (`MORPH_COUNTS`), and his body's both plain and with a picture
 * for his face. `check:no-midwalk-links` fails if he asks for any other.
 */
export function keebKerbShaders(): Group {
  const nought = (size: number): Float32BufferAttribute => new Float32BufferAttribute(new Float32Array(3 * size), size);
  const point = (morphs: number): BufferGeometry => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', nought(3));
    geometry.setAttribute('normal', nought(3));
    geometry.setAttribute('uv', nought(2));
    geometry.setAttribute('color', nought(3));
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(12), 4));
    geometry.setAttribute('skinWeight', nought(4));
    geometry.morphAttributes.position = Array.from({ length: morphs }, () => nought(3));
    geometry.morphAttributes.normal = Array.from({ length: morphs }, () => nought(3));
    geometry.morphTargetsRelative = true;
    return geometry;
  };

  const face = new DataTexture(new Uint8Array(4), 1, 1);
  face.colorSpace = SRGBColorSpace;
  face.needsUpdate = true;

  const group = new Group();
  group.name = 'keeb-kerb-shaders';
  group.visible = false;
  const bone = new Bone();
  group.add(bone);
  const skeleton = new Skeleton([bone]);
  const [ears, body] = [point(MORPH_COUNTS.ears), point(MORPH_COUNTS.body)];
  for (const [geometry, map] of [[ears, undefined], [body, undefined], [body, face]] as const) {
    const mesh = new SkinnedMesh(geometry, toonMaterial(0xffffff, { vertexColors: true, ...(map ? { map } : {}) }));
    mesh.name = 'keeb-kerb-shaders';
    mesh.bind(skeleton);
    group.add(mesh);
  }
  return group;
}
