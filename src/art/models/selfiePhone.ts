import { Color, Float32BufferAttribute, Mesh, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import { PALETTE } from '../../core/palette';
import phoneUrl from '../assets/selfiePhone.glb?url';
import { readGlbParts } from '../style/glb';
import { markShared, toonMaterial } from '../style/materials';

/**
 * **The phone she takes selfies with** (`art/sculta/selfie_phone.sculta`, `pnpm run sculpt:selfie-phone`):
 * one mesh in the corner-coloured paint the stalls' goods wear, so it brings no material of its own. Its
 * frame is its lens's: see `selfiePhonePlan.ts`. Fetched with `selfie/Selfie.ts`, never at the start.
 */
const COLOURS: Readonly<Record<string, number>> = {
  case: PALETTE.markerPink,
  glass: PALETTE.remoteBlack,
  bump: PALETTE.blossomWhite,
  eyes: PALETTE.remoteBlack,
  heart: PALETTE.blossomWhite,
};

let shape: BufferGeometry | null = null;

function phoneGeometry(): BufferGeometry {
  if (shape) return shape;
  const parts = readGlbParts(modelBytes(phoneUrl));
  const merged = mergeGeometries(
    Object.entries(COLOURS).map(([name, colour]) => {
      const part = parts.get(name);
      if (!part) throw new Error(`selfiePhone.glb has no '${name}': run pnpm run sculpt:selfie-phone`);
      const flat = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
      for (const attribute of Object.keys(flat.attributes)) if (attribute !== 'position' && attribute !== 'normal') flat.deleteAttribute(attribute);
      flat.translate(part.position.x, part.position.y, part.position.z);
      const paint = new Color(colour).toArray();
      flat.setAttribute('color', new Float32BufferAttribute(Array.from({ length: flat.getAttribute('position').count }, () => paint).flat(), 3));
      return flat;
    }),
  );
  if (!merged) throw new Error('selfiePhone: its parts would not merge');
  merged.computeBoundingSphere();
  return (shape = markShared(merged));
}

export function createSelfiePhone(): Mesh {
  const phone = new Mesh(phoneGeometry(), toonMaterial(0xffffff, { vertexColors: true }));
  phone.name = 'selfie-phone';
  // Out for a second, and up by her face: a shadow of it would come and go across her.
  phone.castShadow = false;
  phone.receiveShadow = false;
  return phone;
}
