import { Color, Float32BufferAttribute, SphereGeometry, type BufferGeometry } from 'three';

/**
 * **A ball in checks** — a sphere whose faces carry a two-colour checkerboard
 * as vertex colours (draw it with a material whose `vertexColors` is on, over
 * white). `around` checks round the middle (even, so the pattern meets itself
 * at the seam), `around / 2` rows from pole to pole, so the squares are square
 * at the equator.
 *
 * Each check is `facesPerCheck` faces on a side, so the sphere's own segment
 * counts are multiples of the checks and every face lies wholly in one check:
 * its colour is decided by the parity of the check its centre's UV falls in,
 * `(floor(u · around) + floor(v · around / 2)) % 2` — `colours[0]` on even.
 *
 * Non-indexed (each face owns its three vertices, so a face's colour cannot
 * bleed into its neighbour's), normals kept from the sphere so it shades round.
 * Keeb-Kerb's ball is the first user (#791: `minigames/keebKerb/look.ts`'s
 * `checkA`, `checkB` and `shape.checksAround`); nothing in here knows that.
 */
export function checkerSphereGeometry(
  radius: number,
  around: number,
  colours: readonly [number, number],
  facesPerCheck = 2,
): BufferGeometry {
  if (!Number.isInteger(around) || around < 2 || around % 2 !== 0) {
    throw new Error(`checkerSphereGeometry: ${around} checks around cannot meet at the seam — it must be an even whole number`);
  }
  const rows = around / 2;
  const indexed = new SphereGeometry(radius, around * facesPerCheck, rows * facesPerCheck);
  const sphere = indexed.toNonIndexed();
  indexed.dispose();
  const uv = sphere.getAttribute('uv');
  const count = sphere.getAttribute('position').count;
  const paint = colours.map((hex) => new Color(hex));
  const rgb = new Float32Array(count * 3);
  for (let face = 0; face < count; face += 3) {
    let u = 0;
    let v = 0;
    for (let k = 0; k < 3; k += 1) {
      u += uv.getX(face + k) / 3;
      v += uv.getY(face + k) / 3;
    }
    const parity = (Math.floor(u * around) + Math.floor(v * rows)) % 2;
    const colour = paint[parity === 0 ? 0 : 1]!;
    for (let k = 0; k < 3; k += 1) {
      rgb[(face + k) * 3] = colour.r;
      rgb[(face + k) * 3 + 1] = colour.g;
      rgb[(face + k) * 3 + 2] = colour.b;
    }
  }
  sphere.setAttribute('color', new Float32BufferAttribute(rgb, 3));
  return sphere;
}
