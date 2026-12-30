/**
 * **Takes out of the pets' coats, dresses and shoes what nobody sees.**
 *
 * ```
 * pnpm run lighten:pet-clothes          # writes src/art/assets/petClothes.glb
 * ```
 *
 * They were made as cloth with a thickness: every piece had a whole lining, a
 * few millimetres inside it and exactly as finely made. On a pet it lies
 * between the cloth and the fur; on the rail, down a neck or in at a hem, the
 * back of the cloth itself does as well (`petClothesKit.ts` paints both
 * sides). So the lining goes, and the turned edge that joined it stays. Then
 * each piece is simplified by no more than {@link WITHIN}, less than a pixel at
 * the closest she can stand to one.
 *
 * What is left is the model's own points, so it all fits as it did. The shipped
 * file has been through it once: a second run simplifies it a little further.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { simplifyWithin, triangleCount } from '../src/core/instancedLod.ts';
import { holdToBudget } from './lib/modelBudgets.mts';
import { rewriteGlb } from './lib/rewriteGlb.mts';

const FILE = 'src/art/assets/petClothes.glb';

/** The cloth's thickness and how far a piece may move, in each body's own metres: RiPika's is about twice the others' (`pet_clothes_constants.py`). */
const THICK = { critter: 0.004, puff: 0.004, ripika: 0.006 } as const;
const WITHIN = { critter: 0.0012, puff: 0.0012, ripika: 0.0024 } as const;

const planOf = (name: string): keyof typeof THICK => {
  const plan = name.split('.')[1];
  if (plan !== 'critter' && plan !== 'puff' && plan !== 'ripika') throw new Error(`lighten-pet-clothes: ${name} is for no body it knows`);
  return plan;
};

/** Which of `part`'s triangles are the lining: cloth close behind them, and facing the middle. */
function withoutLining(part: BufferGeometry, thick: number, shoe: boolean): BufferGeometry {
  const at = part.getAttribute('position');
  const count = triangleCount(part);
  const corner = (k: number, into: Vector3): Vector3 => into.fromBufferAttribute(at, part.index ? part.index.getX(k) : k);
  part.computeBoundingBox();
  const middle = part.boundingBox!.getCenter(new Vector3());
  const cloth = new Mesh(part, new MeshBasicMaterial({ side: DoubleSide }));
  const ray = new Raycaster();
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const kept: number[] = [];
  for (let t = 0; t < count; t += 1) {
    corner(t * 3, a);
    corner(t * 3 + 1, b);
    corner(t * 3 + 2, c);
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const centre = a.clone().add(b).add(c).divideScalar(3);
    const out = centre.clone().sub(middle);
    // A coat is wrapped round an upright middle; a shoe closes under the foot as well.
    if (!shoe) out.y = 0;
    ray.set(centre, normal.clone().negate());
    ray.near = thick * 0.2;
    ray.far = thick * 1.8;
    const lining = normal.dot(out) < 0 && ray.intersectObject(cloth).length > 0;
    if (!lining) for (let k = 0; k < 3; k += 1) kept.push(part.index ? part.index.getX(t * 3 + k) : t * 3 + k);
  }
  const light = new BufferGeometry();
  for (const [name, attribute] of Object.entries(part.attributes)) light.setAttribute(name, attribute);
  light.setIndex(kept);
  return light;
}

/** `part`'s loose pieces of fewer than 30 triangles (null if it has none), and the rest of it. */
function smallPiecesOf(part: BufferGeometry): [BufferGeometry | null, BufferGeometry] {
  const at = part.getAttribute('position');
  const pieceOf = new Map<string, string>();
  const root = (point: string): string => {
    const next = pieceOf.get(point) ?? point;
    return next === point ? point : root(next);
  };
  const corners = Array.from({ length: triangleCount(part) * 3 }, (_, k) => part.index!.getX(k));
  const points = corners.map((v) => `${at.getX(v)},${at.getY(v)},${at.getZ(v)}`);
  points.forEach((point, k) => pieceOf.set(root(point), root(points[k - (k % 3)]!)));
  const size = new Map<string, number>();
  for (const point of points) size.set(root(point), (size.get(root(point)) ?? 0) + 1 / 3);
  const only = (small: boolean): BufferGeometry => {
    const some = part.clone();
    some.setIndex(corners.filter((_, k) => size.get(root(points[k]!))! < 29.5 === small));
    return some;
  };
  const small = only(true);
  return [small.index!.count > 0 ? small : null, only(false)];
}

const { out, before, after } = rewriteGlb(readFileSync(FILE), (name, part, metresPerUnit) => {
  const plan = planOf(name);
  const shoe = /^(wellies|trainers|slippers)\./.test(name);
  const single = withoutLining(part, THICK[plan] / metresPerUnit, shoe);
  // The party dress's dots are left as they are: drawn again as fewer, bigger
  // triangles, one lies in a plane with the cloth under it (`check:coplanar`).
  const [dots, cloth] = name.startsWith('partyDress.') ? smallPiecesOf(single) : [null, single];
  const simple = simplifyWithin(cloth, WITHIN[plan] / metresPerUnit, false) ?? cloth;
  const light = dots ? mergeGeometries([simple, dots].map((piece) => piece.toNonIndexed())) : simple;
  console.log(`  ${name}: ${triangleCount(part)} -> ${triangleCount(single)} without its lining -> ${triangleCount(light)}`);
  return light;
});
writeFileSync(FILE, out);
console.log(`${before} triangles -> ${after}`);
holdToBudget(FILE);
