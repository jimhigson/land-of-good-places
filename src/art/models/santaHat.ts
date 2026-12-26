import { modelBytes } from '../../core/modelFile';
import { Group, Mesh, type MeshToonMaterial } from 'three';
import santaHatUrl from '../assets/santaHat.glb?url';
import { ART } from '../style/artPalette';
import { readGlbParts } from '../style/glb';
import { markShared, solid, toonMaterial } from '../style/materials';

/**
 * **The Santa hat**, modelled in Sculta (`art/sculta/santa_hat.sculta`, built
 * by `scripts/build-santa-hat.mts`): red felt, and one part for the fur of the
 * band and the bobble.
 *
 * The file is for a head **one unit wide**, its origin the middle of the band,
 * so this one hat goes on everybody: her, the crowd, the shopkeepers and the
 * pets. Whoever builds a head says how wide it is and stands the hat where that
 * head's band sits.
 *
 * It asks `kid.ts` for nothing, because `kid.ts` builds one.
 */
const parts = readGlbParts(modelBytes(santaHatUrl));
for (const part of parts.values()) markShared(part.geometry);

let felt: MeshToonMaterial | null = null;
let fur: MeshToonMaterial | null = null;

function piece(name: 'felt' | 'fur', material: MeshToonMaterial): Mesh {
  const part = parts.get(name);
  if (!part) throw new Error(`santaHat: santaHat.glb has no part '${name}'. Re-run scripts/build-santa-hat.mts.`);
  const mesh = solid(new Mesh(part.geometry, material));
  mesh.name = `santaHat.${name}`;
  return mesh;
}

/** A Santa hat for a head `headWidth` metres across. Its geometry and paint are shared by every one of them. */
export function createSantaHat(headWidth: number): Group {
  felt ??= markShared(toonMaterial(ART.jumperRedDark));
  fur ??= markShared(toonMaterial(ART.cream));
  const root = new Group();
  root.name = 'santaHat';
  const sized = new Group();
  sized.scale.setScalar(headWidth);
  sized.add(piece('felt', felt), piece('fur', fur));
  root.add(sized);
  return root;
}
