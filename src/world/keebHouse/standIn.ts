import { Bone, BufferGeometry, DataTexture, Float32BufferAttribute, Group, Skeleton, SkinnedMesh, SRGBColorSpace, Uint16BufferAttribute } from 'three';
import { toonMaterial } from '../../art/style/materials';

/**
 * **Keeb-Kerb's shaders, without Keeb-Kerb.** His body is fetched only when she
 * comes near his house (`host.ts`), so the park's warm-up behind the cover
 * (`boot/shaderWarmup.ts`) could not make his shaders, and she waited for them
 * on the walk to his door. This is one point, never shown, that asks for the
 * same three: skinned, with two morphs and painted corners as his body is, once
 * plain and once with a picture for his face. `check:no-midwalk-links` fails if
 * his body asks for any other.
 */
export function keebKerbShaders(): Group {
  const geometry = new BufferGeometry();
  const nought = (size: number): Float32BufferAttribute => new Float32BufferAttribute(new Float32Array(3 * size), size);
  geometry.setAttribute('position', nought(3));
  geometry.setAttribute('normal', nought(3));
  geometry.setAttribute('uv', nought(2));
  geometry.setAttribute('color', nought(3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(12), 4));
  geometry.setAttribute('skinWeight', nought(4));
  geometry.morphAttributes.position = [nought(3), nought(3)];
  geometry.morphAttributes.normal = [nought(3), nought(3)];
  geometry.morphTargetsRelative = true;

  const face = new DataTexture(new Uint8Array(4), 1, 1);
  face.colorSpace = SRGBColorSpace;
  face.needsUpdate = true;

  const group = new Group();
  group.name = 'keeb-kerb-shaders';
  group.visible = false;
  const bone = new Bone();
  group.add(bone);
  const skeleton = new Skeleton([bone]);
  for (const map of [undefined, face]) {
    const mesh = new SkinnedMesh(geometry, toonMaterial(0xffffff, { vertexColors: true, ...(map ? { map } : {}) }));
    mesh.name = 'keeb-kerb-shaders';
    mesh.bind(skeleton);
    group.add(mesh);
  }
  return group;
}
