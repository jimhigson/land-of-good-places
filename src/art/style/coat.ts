import type { MeshToonMaterial } from 'three';
import { toonMaterial, type ToonOptions } from './materials';
import { locks, raggedEdges, type EdgeKind } from './raggedEdges';

/**
 * **Hair and fur, close up** (Jim, 1 January 2027: *"a similar shader on the cell shading of hair, only when up close, to
 * suggest strands and tufts etc depending on the style. Also on pets with different parameters"*). Where one flat shade
 * meets the next, the edge is made of locks that lie as the hair does; nothing is painted, and there is no texture. Which
 * way it lies and how it is cut are on the shape's own corners (`coatShape.ts`), so every head of hair and every pet share
 * one shader, whatever their colour.
 */
const LOCKS: EdgeKind = locks('coat', {
  wide: 1,
  long: 'coatCut.y',
  least: 'coatCut.z',
  stray: 'coatCut.w',
  bend: 'coatBend',
  // A whole number of waves round, so the last lock meets the first.
  wave: 'at.y * 0.9 + at.x * 18.8495559 / coatCut.x',
  around: 'coatCut.x',
  // Under this an edge is a speck or two different from a plain one, and none of it is worked out.
  fade: [6.5, 8],
});
/**
 * A lock may not take its light from further round than this, or the far side of a small ear shows on the near one. Locks
 * are of the lighter shade lying over the darker: under the tuck of a bob, where the slope is steep for a moment, the
 * other way made a row of dark specks.
 */
const MOST = [0.03, 0.24] as const;
/** The middle of the window a face is painted in keeps plain edges, and they come in round it. */
const ROUND_A_FACE = 'smoothstep(0.75, 1.1, length((vMapUv - vec2(0.5, 0.47)) / vec2(0.5, 0.46)))';

/** {@link toonMaterial} for hair or fur, on shapes that have been combed (`coatShape.ts`). One that has not is plain. */
export function coatMaterial(colour: number, options: ToonOptions = {}): MeshToonMaterial {
  return asCoat(toonMaterial(colour, options));
}

/** The same for a toon material made elsewhere: a furry head's, with a face on it. */
export function asCoat(material: MeshToonMaterial): MeshToonMaterial {
  raggedEdges(material, { on: 'coat', kind: LOCKS, most: MOST, ...(material.map ? { share: ROUND_A_FACE } : {}) });
  return material;
}
