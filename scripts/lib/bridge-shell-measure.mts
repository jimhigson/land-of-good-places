/**
 * **Measures a bent bridge**: is it one piece, closed, and unfolded?
 *
 * The one owner of that measurement, for the two places that ask it: the
 * procgen invariant (`test/procgen/invariants.ts`, the five suite seeds on
 * every PR) and `check:bridge-shell` (every bridge of every shipped park).
 * Pure geometry over what it is handed — no park, no seed — so the test tree
 * can import it statically.
 */
import { Vector3 } from 'three';

/** What {@link measureBentShell} reads off one bent bridge. */
export interface ShellReading {
  readonly pieces: number;
  readonly open: number;
  readonly crowded: number;
  readonly folded: number;
  /** The least cosine between a face and the bend's own surface there (1: exactly along it). */
  readonly worstCos: number;
  readonly firstFold: string;
}

/**
 * Welds a bent bridge at half a millimetre (glTF splits a point at every
 * crease and seam), counts its pieces and its edges by how many faces share
 * them, and asks of every face whether the bend turned it over: the bend's
 * Jacobian at the face's centre, by central differences, carries the model
 * face's normal to the normal the bent surface has there (its cofactor), and
 * the drawn face must point the same way.
 */
export function measureBentShell(
  position: { readonly count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number },
  index: readonly number[] | ArrayLike<number>,
  model: { getX(i: number): number; getY(i: number): number; getZ(i: number): number },
  bend: { point(x: number, y: number, z: number, out: Vector3): Vector3 },
): ShellReading {
  const weld = new Int32Array(position.count);
  const ids = new Map<string, number>();
  for (let i = 0; i < position.count; i += 1) {
    const key = `${Math.round(position.getX(i) * 2000)},${Math.round(position.getY(i) * 2000)},${Math.round(position.getZ(i) * 2000)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = ids.size;
      ids.set(key, id);
    }
    weld[i] = id;
  }
  const tris = Math.floor(index.length / 3);
  const edges = new Map<string, number[]>();
  for (let t = 0; t < tris; t += 1) {
    for (let e = 0; e < 3; e += 1) {
      const p = weld[index[t * 3 + e] as number] as number;
      const q = weld[index[t * 3 + ((e + 1) % 3)] as number] as number;
      const key = p < q ? `${p},${q}` : `${q},${p}`;
      const list = edges.get(key);
      if (list) list.push(t);
      else edges.set(key, [t]);
    }
  }
  let open = 0;
  let crowded = 0;
  const parent = new Int32Array(tris).map((_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i] as number] as number;
      i = parent[i] as number;
    }
    return i;
  };
  for (const list of edges.values()) {
    if (list.length === 1) open += 1;
    else if (list.length > 2) crowded += 1;
    for (let j = 1; j < list.length; j += 1) parent[root(list[j] as number)] = root(list[0] as number);
  }
  const pieces = new Set<number>();
  for (let t = 0; t < tris; t += 1) pieces.add(root(t));

  const H = 1e-3;
  const at = (i: number, v: Vector3, from: typeof model): Vector3 => v.set(from.getX(i), from.getY(i), from.getZ(i));
  const p0 = new Vector3();
  const p1 = new Vector3();
  const p2 = new Vector3();
  const n0 = new Vector3();
  const c = new Vector3();
  const jx = new Vector3();
  const jy = new Vector3();
  const jz = new Vector3();
  const lo = new Vector3();
  const hi = new Vector3();
  const m = new Vector3();
  const tmp = new Vector3();
  const drawn = new Vector3();
  const e2 = new Vector3();
  const column = (out: Vector3, dx: number, dy: number, dz: number): Vector3 => {
    bend.point(c.x + dx, c.y + dy, c.z + dz, hi);
    bend.point(c.x - dx, c.y - dy, c.z - dz, lo);
    return out.subVectors(hi, lo).multiplyScalar(1 / (2 * H));
  };
  let folded = 0;
  let worstCos = 1;
  let firstFold = '';
  for (let t = 0; t < tris; t += 1) {
    const i0 = index[t * 3] as number;
    const i1 = index[t * 3 + 1] as number;
    const i2 = index[t * 3 + 2] as number;
    at(i0, p0, model);
    at(i1, p1, model).sub(p0);
    at(i2, p2, model).sub(p0);
    n0.crossVectors(p1, p2);
    if (n0.length() < 1e-9) continue; // a sliver in the model itself: no orientation to keep
    n0.normalize();
    c.copy(p0).addScaledVector(p1, 1 / 3).addScaledVector(p2, 1 / 3);
    column(jx, H, 0, 0);
    column(jy, 0, H, 0);
    column(jz, 0, 0, H);
    const det = jx.dot(tmp.crossVectors(jy, jz));
    m.crossVectors(jy, jz).multiplyScalar(n0.x);
    m.addScaledVector(tmp.crossVectors(jz, jx), n0.y);
    m.addScaledVector(tmp.crossVectors(jx, jy), n0.z);
    at(i0, lo, position);
    at(i1, drawn, position).sub(lo);
    at(i2, e2, position).sub(lo);
    drawn.cross(e2);
    if (drawn.lengthSq() < 1e-24 || m.lengthSq() < 1e-24) continue; // collapsed to nothing: no face to turn over
    const cos = drawn.normalize().dot(m.normalize());
    if (cos < worstCos) worstCos = cos;
    if (cos <= 0 || det < 0) {
      folded += 1;
      if (!firstFold) firstFold = `(${lo.x.toFixed(1)}, ${lo.z.toFixed(1)}, y ${lo.y.toFixed(2)})`;
    }
  }
  return { pieces: pieces.size, open, crowded, folded, worstCos, firstFold };
}


/**
 * **The instrument's controls**, run on a real bent bridge: one fold and one
 * hole, each made in the data rather than the instrument, and each must be
 * seen. The fold: one corner of a face (every copy of it, so the weld still
 * closes) carried across the face's opposite edge in its own plane, which
 * turns that face over. The hole: one face taken away, which must read three
 * open edges. A reading of zero from an instrument that cannot see is the
 * oldest failure in this repository's checks.
 */
export function controlTheShellInstrument(
  position: { readonly count: number; readonly array: ArrayLike<number>; getX(i: number): number; getY(i: number): number; getZ(i: number): number },
  indices: readonly number[],
  model: { getX(i: number): number; getY(i: number): number; getZ(i: number): number },
  bend: { point(x: number, y: number, z: number, out: Vector3): Vector3 },
): { readonly passed: boolean; readonly report: string } {
  let face = -1;
  const u = new Vector3();
  const v = new Vector3();
  for (let t = 0; t < indices.length / 3 && face < 0; t += 1) {
    const [a, b, c] = [indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]] as [number, number, number];
    u.set(position.getX(b) - position.getX(a), position.getY(b) - position.getY(a), position.getZ(b) - position.getZ(a));
    v.set(position.getX(c) - position.getX(a), position.getY(c) - position.getY(a), position.getZ(c) - position.getZ(a));
    if (u.cross(v).length() > 1e-3) face = t;
  }
  if (face < 0) return { passed: false, report: 'no face big enough to turn over' };
  const [a, b, c] = [indices[face * 3], indices[face * 3 + 1], indices[face * 3 + 2]] as [number, number, number];
  const pa = new Vector3(position.getX(a), position.getY(a), position.getZ(a));
  const pb = new Vector3(position.getX(b), position.getY(b), position.getZ(b));
  const bc = new Vector3(position.getX(c), position.getY(c), position.getZ(c)).sub(pb);
  const foot = pb.clone().addScaledVector(bc, pa.clone().sub(pb).dot(bc) / bc.lengthSq());
  const mirrored = foot.multiplyScalar(2).sub(pa);
  const moved = Float32Array.from(position.array);
  for (let i = 0; i < position.count; i += 1) {
    if (Math.abs(position.getX(i) - pa.x) + Math.abs(position.getY(i) - pa.y) + Math.abs(position.getZ(i) - pa.z) > 1e-6) continue;
    moved[i * 3] = mirrored.x;
    moved[i * 3 + 1] = mirrored.y;
    moved[i * 3 + 2] = mirrored.z;
  }
  const folded = measureBentShell(
    { count: position.count, getX: (i) => moved[i * 3] as number, getY: (i) => moved[i * 3 + 1] as number, getZ: (i) => moved[i * 3 + 2] as number },
    indices,
    model,
    bend,
  );
  const holed = measureBentShell(position, indices.slice(0, face * 3).concat(indices.slice(face * 3 + 3)), model, bend);
  const passed = folded.folded >= 1 && folded.open === 0 && holed.open === 3;
  return {
    passed,
    report:
      `a corner carried across its face reads ${folded.folded} fold(s) and ${folded.open} open edge(s) (want ≥ 1 and 0); ` +
      `one face taken away reads ${holed.open} open edge(s) (want 3)`,
  };
}
