import { BufferAttribute, type BufferGeometry, Color } from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import flowerCrownUrl from '../assets/flowerCrown.glb?url';
import { readGlbParts } from '../style/glb';

/**
 * **The Flower Crown**, modelled in Sculta (`art/sculta/flower_crown.sculta`,
 * built by `scripts/build-flower-crown.mts`): primroses and daisies with real
 * petals on a twined green band, all one mesh and drawn in one go.
 *
 * It is in the hats' own head units, ten times over ({@link OVER_SIZE}), its
 * origin the middle of the band. The file is painted in tags, and {@link flowerCrownGeometry} turns those into the
 * colours a crown is wanted in.
 */
export interface FlowerCrownColours {
  readonly primrose: number;
  readonly daisy: number;
  readonly centre: number;
  readonly leaf: number;
}

/** `flower_crown.sculta` works ten times over size, so its small faces survive the joining. */
const OVER_SIZE = 10;

const part = readGlbParts(modelBytes(flowerCrownUrl)).get('crown');
if (!part) throw new Error("flowerCrown: flowerCrown.glb has no part 'crown'. Re-run scripts/build-flower-crown.mts.");
/** A fold sharper than this is an edge: the petals' rims, the leaves' middles. */
const CREASE = (50 * Math.PI) / 180;
// One corner per triangle corner, so a colour stops dead where a petal meets its centre.
const tagged = toCreasedNormals(part.geometry, CREASE).scale(1 / OVER_SIZE, 1 / OVER_SIZE, 1 / OVER_SIZE);

/** What each triangle is part of, by the most of its three corners' paint. */
const ORDER = ['primrose', 'daisy', 'centre'] as const;
const tags: (keyof FlowerCrownColours)[] = [];
{
  const paint = tagged.getAttribute('color');
  for (let at = 0; at < paint.count; at += 3) {
    const sum = [0, 0, 0];
    for (let corner = at; corner < at + 3; corner += 1) {
      sum[0]! += paint.getX(corner);
      sum[1]! += paint.getY(corner);
      sum[2]! += paint.getZ(corner);
    }
    const most = Math.max(...sum);
    tags.push(most > 1.5 ? ORDER[sum.indexOf(most)]! : 'leaf');
  }
}

/** The crown in these colours, as vertex colours. The caller owns it. */
export function flowerCrownGeometry(colours: FlowerCrownColours): BufferGeometry {
  const geometry = tagged.clone();
  const paint = new BufferAttribute(new Float32Array(tags.length * 9), 3);
  const is = {
    primrose: new Color(colours.primrose),
    daisy: new Color(colours.daisy),
    centre: new Color(colours.centre),
    leaf: new Color(colours.leaf),
  };
  tags.forEach((tag, triangle) => {
    const { r, g, b } = is[tag];
    for (let corner = 0; corner < 3; corner += 1) paint.setXYZ(triangle * 3 + corner, r, g, b);
  });
  geometry.setAttribute('color', paint);
  return geometry;
}
