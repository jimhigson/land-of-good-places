import { BufferGeometry, Float32BufferAttribute, Mesh, Object3D, type Material } from 'three';
import { markShared, solid } from '../style/materials';

/**
 * **Her skirt**: a short pleated one from under her shirt to just over her
 * shoes, in place of the shirt's flared hem.
 *
 * It hangs on her body and makes room for her legs by itself: before every draw
 * it asks how far they are lifted and how far apart, and spreads or flattens to
 * suit ({@link hangSkirt}), so sitting, walking, climbing and every ride need
 * say nothing about it. Lined inside, with plain shorts under it that the shirt
 * paints (`shirts.ts`'s `SHORTS_TOP`), so whichever way up she is there is
 * nothing to see.
 */

/** The middle of the hips, in body metres: where it hangs from. */
const HIP_Y = 0.36;
const PLEATS = 9;
/** Down the outside, then back up the lining: [height over the hip, radius, how deep a pleat is]. */
const ROWS = [
  [0.085, 0.325, 0],
  [0.035, 0.37, 0.008],
  [-0.172, 0.435, 0.02],
  [-0.165, 0.415, 0.02],
  [0.05, 0.33, 0],
] as const;
/** She is wider than she is deep. */
const DEEP = 0.94;

let geometry: BufferGeometry | null = null;

export function skirtGeometry(): BufferGeometry {
  if (geometry) return geometry;
  const around = PLEATS * 2;
  const at: number[] = [];
  const index: number[] = [];
  for (const [y, radius, pleat] of ROWS) {
    for (let i = 0; i < around; i += 1) {
      const turn = (i / around) * Math.PI * 2;
      const r = radius + (i % 2 === 0 ? pleat : -pleat);
      at.push(Math.sin(turn) * r, y, Math.cos(turn) * r * DEEP);
    }
  }
  for (let row = 0; row < ROWS.length - 1; row += 1) {
    for (let i = 0; i < around; i += 1) {
      const a = row * around + i;
      const b = row * around + ((i + 1) % around);
      index.push(a, a + around, b, b, a + around, b + around);
    }
  }
  geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(at, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return markShared(geometry);
}

/** What the skirt hangs from, by name: a crowd finds each child's own copy of it. */
export const SKIRT_HANGER = 'skirt-hanger';

/** Hung on `body`, ready for {@link hangSkirt}. */
export function buildSkirt(body: Object3D, material: Material): Mesh {
  const hanger = new Object3D();
  hanger.name = SKIRT_HANGER;
  hanger.position.y = HIP_Y;
  const skirt = solid(new Mesh(skirtGeometry(), material));
  skirt.name = 'skirt';
  hanger.add(skirt);
  body.add(hanger);
  return skirt;
}

/** Makes `hanger` follow the two legs, whoever moves them. */
export function hangSkirt(hanger: Object3D, left: Object3D, right: Object3D): void {
  hanger.updateMatrix = () => {
    const l = left.rotation.x;
    const r = right.rotation.x;
    const lifted = Math.min(1, Math.max(0, -(l + r) / 2) / 1.2);
    const apart = Math.min(1.2, Math.abs(l - r));
    hanger.scale.set(1, 1 - 0.42 * lifted, 1 + 0.1 * apart - 0.12 * lifted);
    hanger.matrix.compose(hanger.position, hanger.quaternion, hanger.scale);
    hanger.matrixWorldNeedsUpdate = true;
  };
}
