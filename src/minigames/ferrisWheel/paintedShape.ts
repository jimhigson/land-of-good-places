import { BufferAttribute, BufferGeometry, Color, Euler, Matrix4, Quaternion, Shape, ShapeGeometry, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Shapes the space wheel and its cars are made of, each in its own paint, for
 * joining into one mesh: `[position, normal, colour]` and an index, nothing else.
 */

const tint = /* @__PURE__ */ new Color();

/** `shape` painted one colour (and, for glass, how solid it is), moved by `stood`. Consumes `shape`. */
export function painted(shape: BufferGeometry, colour: number, stood?: Matrix4, solidity?: number): BufferGeometry {
  for (const name of Object.keys(shape.attributes)) if (name !== 'position' && name !== 'normal') shape.deleteAttribute(name);
  const count = shape.getAttribute('position').count;
  if (!shape.index) shape.setIndex(Array.from({ length: count }, (_, i) => i));
  shape.clearGroups();
  const size = solidity === undefined ? 3 : 4;
  const colours = new Float32Array(count * size);
  tint.set(colour);
  for (let i = 0; i < count; i += 1) {
    tint.toArray(colours, i * size);
    if (solidity !== undefined) colours[i * size + 3] = solidity;
  }
  shape.setAttribute('color', new BufferAttribute(colours, size));
  return stood ? shape.applyMatrix4(stood) : shape;
}

/** Painted shapes as one. */
export function joined(shapes: readonly BufferGeometry[]): BufferGeometry {
  const whole = mergeGeometries([...shapes], false);
  if (!whole) throw new Error('paintedShape: the parts would not join');
  for (const shape of shapes) shape.dispose();
  whole.computeBoundingSphere();
  return whole;
}

/** One ring of a {@link shell}: how far out along `X` and along `Z`, and how high. */
export type Ring = readonly [x: number, z: number, y: number];

/**
 * A round (or oval) skin through `rings`, listed from the foot up for one seen
 * from outside. A ring of no size closes it to a point.
 */
export function shell(rings: readonly Ring[], sides: number): BufferGeometry {
  const at: number[] = [];
  const corners: number[] = [];
  for (const [x, z, y] of rings) for (let i = 0; i < sides; i += 1) at.push(Math.sin((i / sides) * Math.PI * 2) * x, y, Math.cos((i / sides) * Math.PI * 2) * z);
  for (let ring = 0; ring + 1 < rings.length; ring += 1) {
    const [lowX] = rings[ring]!;
    const [highX] = rings[ring + 1]!;
    for (let i = 0; i < sides; i += 1) {
      const a = ring * sides + i;
      const b = ring * sides + ((i + 1) % sides);
      if (lowX > 0) corners.push(a, b, b + sides);
      if (highX > 0) corners.push(a, b + sides, a + sides);
    }
  }
  return indexed(at, corners);
}

/** A thin bar up a {@link shell}'s side at `bearing` (0 is `+Z`), `wide` across and `deep` in from the skin. */
export function rib(rings: readonly Ring[], bearing: number, wide: number, deep: number): BufferGeometry {
  const sin = Math.sin(bearing);
  const cos = Math.cos(bearing);
  const at: number[] = [];
  const corners: number[] = [];
  for (const [x, z, y] of rings) {
    for (const [across, inward] of [[-wide / 2, -0.015], [wide / 2, -0.015], [wide / 2, deep], [-wide / 2, deep]] as const) {
      at.push(sin * (x - inward) + cos * across, y, cos * (z - inward) - sin * across);
    }
  }
  for (let ring = 0; ring + 1 < rings.length; ring += 1) {
    for (let side = 0; side < 4; side += 1) {
      const a = ring * 4 + side;
      const b = ring * 4 + ((side + 1) % 4);
      corners.push(a, b, b + 4, a, b + 4, a + 4);
    }
  }
  return flat(at, corners);
}

/** A flat plate `thick` through, of the outline `points` in the plane of `Z` (across the page) and `Y`, standing about `X = 0`. */
export function plate(points: readonly (readonly [z: number, y: number])[], thick: number): BufferGeometry {
  const face = new ShapeGeometry(new Shape(points.map(([z, y]) => new Vector2(z, y))));
  const place = face.getAttribute('position');
  const turns = face.index!;
  const at: number[] = [];
  const corners: number[] = [];
  for (const x of [thick / 2, -thick / 2]) for (let i = 0; i < place.count; i += 1) at.push(x, place.getY(i), place.getX(i));
  const n = place.count;
  for (let i = 0; i < turns.count; i += 3) {
    const [a, b, c] = [turns.getX(i), turns.getX(i + 1), turns.getX(i + 2)];
    corners.push(a, c, b, n + a, n + b, n + c);
  }
  // `ShapeGeometry` may have turned the outline round, so the edge is walked in its own order.
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    corners.push(i, j, n + j, i, n + j, n + i);
  }
  face.dispose();
  return flat(at, corners);
}

/** Smooth normals over shared corners. */
export function indexed(at: readonly number[], corners: readonly number[]): BufferGeometry {
  const made = new BufferGeometry();
  made.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  made.setIndex([...corners]);
  made.computeVertexNormals();
  return made;
}

/** Every face flat, with corners of its own. */
export function flat(at: readonly number[], corners: readonly number[]): BufferGeometry {
  const shared = indexed(at, corners);
  const made = shared.toNonIndexed();
  made.computeVertexNormals();
  shared.dispose();
  return made;
}

/** Where a part stands: `[x, y, z]`, turned `[x, y, z]`, stretched. */
export function stood(at: readonly [number, number, number], turn: readonly [number, number, number] = [0, 0, 0], size: readonly [number, number, number] = [1, 1, 1]): Matrix4 {
  return new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...size));
}

/** Says how much of the snow that lies stays on this painted shape, by a fourth number to its colours (`art/style/snowTops.ts`). */
export function snowed(shape: BufferGeometry, share: number): BufferGeometry {
  const colour = shape.getAttribute('color');
  const four = new Float32Array(colour.count * 4);
  for (let i = 0; i < colour.count; i += 1) four.set([colour.getX(i), colour.getY(i), colour.getZ(i), share], i * 4);
  const copy = shape.clone();
  return copy.setAttribute('color', new BufferAttribute(four, 4));
}
