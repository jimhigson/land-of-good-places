import { Color, Float32BufferAttribute, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import { PALETTE } from '../../core/palette';
import shelfLampUrl from '../assets/shelfLamp.glb?url';
import { readGlbParts } from '../style/glb';
import { markShared } from '../style/materials';

/**
 * **The lamp along a bookcase's top**: a slim brass hood on two necks, glowing along its edges
 * (`art/sculta/shelf_lamp.sculta`, `pnpm run sculpt:shelf-lamp`). It is a
 * geometry and not a mesh because each is baked into its bookcase
 * (`libraryRoomAssets.ts`'s `libraryBookcaseBaked`), so forty of them cost no
 * draw at all. Its origin is the front edge of the case's top, +Z out over the
 * books. The light it gives is `world/library/shelfLamps.ts`'s.
 */

/** The glass is lit from inside: its paint is this many times as bright as paint is, so it shines in the dim room without a material of its own. */
export const LAMP_GLASS = 3.2;

/** The rails' own glass, less so: it keeps its yellow. */
const RAIL_GLASS = 2.2;
/** Dark brass, so what glows is the glass. */
const BRASS = 0.3;

let geometry: BufferGeometry | null = null;

export function shelfLampGeometry(): BufferGeometry {
  if (geometry) return geometry;
  const parts = readGlbParts(modelBytes(shelfLampUrl));
  const pieces = (
    [
      ['lamp_shade', new Color(PALETTE.fairyWarm).multiplyScalar(RAIL_GLASS)],
      ['lamp_brass', new Color(PALETTE.liftFrame).multiplyScalar(BRASS)],
    ] as const
  ).map(([name, colour]) => {
    const part = parts.get(name);
    if (!part) throw new Error(`shelfLamp.glb has no '${name}'`);
    const flat = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    for (const attribute of Object.keys(flat.attributes)) if (attribute !== 'position' && attribute !== 'normal') flat.deleteAttribute(attribute);
    flat.translate(part.position.x, part.position.y, part.position.z);
    const count = flat.getAttribute('position').count;
    flat.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => colour.toArray()).flat(), 3));
    return flat;
  });
  const merged = mergeGeometries(pieces);
  if (!merged) throw new Error('shelfLamp: its parts would not merge');
  geometry = markShared(merged);
  return geometry;
}
