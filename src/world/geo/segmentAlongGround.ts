import { BufferGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, Uint32BufferAttribute, Vector3, type Object3D } from 'three';
import { isKeptRigidOnSphere, SPHERE_WARP_MAX_SEGMENT } from './warp';

/**
 * **Builds a long face with enough triangles to bend** — for the builder of a
 * thing big enough to be warped onto the planet (`geo/warp.ts`), on a geometry
 * that has no segment count of its own to ask for (an extruded plan, a rounded
 * box, a hand-built buffer).
 *
 * The warp moves vertices and nothing else (Jim, 15 Dec 2026: *"let's solve
 * that by just adding extra triangles to the mesh at the start rather than
 * making the curvature util do it"*), so a face 24 m long has to be drawn with
 * vertices along it, or it stays a straight chord cutting under the curve. A
 * primitive that takes a segment count (`BoxGeometry`, `PlaneGeometry`,
 * `CylinderGeometry`) is given one from `sphereSegments` instead; this is for
 * the rest.
 *
 * Every triangle edge longer than `maxSegment` **along the ground** — its
 * `(x, z)` run in the thing's frame, which `toThing` carries the geometry into
 * (by default the geometry's own, `+Y` up) — is cut, and the pieces again, into
 * the fewest pieces that fit; an edge that is short enough, vertical or not, is
 * never touched. Where an edge is cut depends on that edge alone, so the two
 * triangles either side of it cut it at the same new vertex and no crack
 * opens. Every attribute is carried to the new vertex by interpolation (normals
 * renormalised), material groups are kept, and a geometry with nothing too
 * long comes back untouched.
 */
export function segmentGeometryAlongGround(
  geometry: BufferGeometry,
  toThing: Matrix4 | null = null,
  maxSegment = SPHERE_WARP_MAX_SEGMENT,
): BufferGeometry {
  const position = geometry.getAttribute('position');
  if (!position) return geometry;
  const index = geometry.getIndex();
  const corners = index ? index.count : position.count;
  const at = (k: number): number => (index ? index.getX(k) : k);
  // Positions in the thing's frame, for measuring runs along the ground; new
  // vertices are midpoints, which a linear map keeps midpoints.
  const ground: number[] = [];
  const _v = new Vector3();
  const groundOf = (v: number): void => {
    const list = values[0]!;
    _v.set(list[v * 3]!, list[v * 3 + 1]!, list[v * 3 + 2]!);
    if (toThing) _v.applyMatrix4(toThing);
    ground[v * 2] = _v.x;
    ground[v * 2 + 1] = _v.z;
  };
  const run = (i: number, j: number): number => Math.hypot(ground[i * 2]! - ground[j * 2]!, ground[i * 2 + 1]! - ground[j * 2 + 1]!);

  const names = ['position', ...Object.keys(geometry.attributes).filter((name) => name !== 'position')];
  const sizes = names.map((name) => geometry.getAttribute(name).itemSize);
  const values: number[][] = names.map((name, k) => {
    const attribute = geometry.getAttribute(name);
    const size = sizes[k] ?? 1;
    const out: number[] = new Array<number>(attribute.count * size);
    for (let v = 0; v < attribute.count; v += 1) {
      for (let c = 0; c < size; c += 1) out[v * size + c] = attribute.getComponent(v, c);
    }
    return out;
  });

  for (let v = 0; v < position.count; v += 1) groundOf(v);

  // Anything to do?
  let anyTooLong = false;
  for (let k = 0; k + 2 < corners && !anyTooLong; k += 3) {
    const a = at(k);
    const b = at(k + 1);
    const c = at(k + 2);
    anyTooLong = run(a, b) > maxSegment || run(b, c) > maxSegment || run(c, a) > maxSegment;
  }
  if (!anyTooLong) return geometry;

  const normalAt = names.indexOf('normal');
  let vertices = position.count;
  const middles = new Map<number, number>();
  /**
   * Where edge i–j is cut: so that it ends in exactly `ceil(run / max)` pieces,
   * the fewest that fit, cut `floor(n/2)` pieces from whichever end comes first
   * in space — a rule of the edge alone, so both triangles either side of it
   * (even in a geometry whose triangles share no vertices) cut it at the same
   * point. Halving instead would round every edge up to a power of two pieces:
   * an edge five times too long would get eight.
   */
  const cutOf = (i: number, j: number): number => {
    const key = i < j ? i * 4294967296 + j : j * 4294967296 + i;
    const known = middles.get(key);
    if (known !== undefined) return known;
    const pieces = Math.ceil(run(i, j) / maxSegment - 1e-9);
    const p = values[0]!;
    const iFirst =
      p[i * 3]! !== p[j * 3]! ? p[i * 3]! < p[j * 3]! : p[i * 3 + 1]! !== p[j * 3 + 1]! ? p[i * 3 + 1]! < p[j * 3 + 1]! : p[i * 3 + 2]! <= p[j * 3 + 2]!;
    const [from, to] = iFirst ? [i, j] : [j, i];
    const t = Math.floor(pieces / 2) / pieces;
    const m = vertices;
    vertices += 1;
    names.forEach((_, k) => {
      const size = sizes[k] ?? 1;
      const list = values[k]!;
      let length = 0;
      for (let c = 0; c < size; c += 1) {
        const value = list[from * size + c]! + (list[to * size + c]! - list[from * size + c]!) * t;
        list.push(value);
        length += value * value;
      }
      if (k === normalAt && length > 0) {
        const scale = 1 / Math.sqrt(length);
        for (let c = 0; c < size; c += 1) list[m * size + c]! *= scale;
      }
    });
    groundOf(m);
    middles.set(key, m);
    return m;
  };

  /** Edge i–j as the vertices along it, `i` first: cut where {@link cutOf} cuts it, and its pieces again. */
  const along = (i: number, j: number): number[] => {
    if (run(i, j) <= maxSegment) return [i, j];
    const m = cutOf(i, j);
    return [...along(i, m), ...along(m, j).slice(1)];
  };

  const out: number[] = [];
  /**
   * A sliver — two long edges out of `a`, a short one from `b` to `c` — cut as
   * a strip: the vertices along `a`–`b` and along `a`–`c`, stitched across,
   * each step taken on whichever side is behind. Cut like a broad triangle
   * instead (both long edges cut, three triangles, each a sliver again), an
   * edge of `n` pieces cost 3^log2(n) triangles where the strip costs 2n − 1:
   * 27 against 15 at eight pieces. Faces long one way and short the other — a
   * wall, a cornice, the fan an extruded plan's cap is triangulated into — are
   * nearly all slivers.
   */
  const stitch = (a: number, b: number, c: number, next: number): void => {
    const sideB = along(a, b);
    const sideC = along(a, c);
    const p = sideB.length - 1;
    const q = sideC.length - 1;
    split(a, sideB[1]!, sideC[1]!, next);
    let i = 1;
    let j = 1;
    while (i < p || j < q) {
      if (j >= q || (i < p && (i + 1) / p <= (j + 1) / q)) {
        split(sideB[i]!, sideB[i + 1]!, sideC[j]!, next);
        i += 1;
      } else {
        split(sideB[i]!, sideC[j + 1]!, sideC[j]!, next);
        j += 1;
      }
    }
  };
  const split = (a: number, b: number, c: number, depth: number): void => {
    const ab = run(a, b) > maxSegment;
    const bc = run(b, c) > maxSegment;
    const ca = run(c, a) > maxSegment;
    if (depth > 16 || (!ab && !bc && !ca)) {
      out.push(a, b, c);
      return;
    }
    const next = depth + 1;
    if (ab && bc && ca) {
      // Broad: long every way, so it needs vertices inside it, not only along
      // its edges.
      const mab = cutOf(a, b);
      const mbc = cutOf(b, c);
      const mca = cutOf(c, a);
      split(a, mab, mca, next);
      split(mab, b, mbc, next);
      split(mca, mbc, c, next);
      split(mab, mbc, mca, next);
    } else if (ab && bc) {
      stitch(b, c, a, next);
    } else if (bc && ca) {
      stitch(c, a, b, next);
    } else if (ca && ab) {
      stitch(a, b, c, next);
    } else if (ab) {
      // One long edge, so the other two are short and so is any line from the
      // cut to the far corner.
      const m = cutOf(a, b);
      split(a, m, c, next);
      split(m, b, c, next);
    } else if (bc) {
      const m = cutOf(b, c);
      split(a, b, m, next);
      split(a, m, c, next);
    } else {
      const m = cutOf(c, a);
      split(a, b, m, next);
      split(m, b, c, next);
    }
  };

  /**
   * A strip-shaped quad `w x y z` — `w`→`x` and `z`→`y` its long sides, the
   * other two short — stitched across from the `w`–`z` end, the same way as
   * {@link stitch}.
   */
  const stripQuad = (w: number, x: number, y: number, z: number): void => {
    const sideP = along(w, x);
    const sideQ = along(z, y);
    const p = sideP.length - 1;
    const q = sideQ.length - 1;
    let i = 0;
    let j = 0;
    while (i < p || j < q) {
      if (j >= q || (i < p && (i + 1) / p <= (j + 1) / q)) {
        split(sideP[i]!, sideP[i + 1]!, sideQ[j]!, 1);
        i += 1;
      } else {
        split(sideP[i]!, sideQ[j + 1]!, sideQ[j]!, 1);
        j += 1;
      }
    }
  };

  const spot = (v: number): string => {
    const list = values[0]!;
    return `${list[v * 3]},${list[v * 3 + 1]},${list[v * 3 + 2]}`;
  };
  const edgeKey = (i: number, j: number): string => {
    const a = spot(i);
    const b = spot(j);
    return a < b ? `${a}|${b}` : `${b}|${a}`;
  };
  const component = (k: number, v: number, c: number): number => values[k]![v * (sizes[k] ?? 1) + c]!;
  /**
   * **A long diagonal across a flat quad is not an edge anything sees**, so
   * two triangles that make one flat, convex, strip-shaped quad — a wall's
   * face, a cornice's — are cut as that quad, from end to end. Cut as two
   * triangles, the diagonal is as long as the wall and is cut as often, which
   * doubles the strip: 4n − 2 triangles where the quad needs 2n.
   *
   * Only where nothing can show it: the two lie in one plane, and every
   * attribute (normal, uv, colour) is one affine function across both — the
   * fourth corner's values are what the first triangle's would be extended
   * there — so any triangulation of the quad draws exactly the same thing.
   * Returns false, having emitted nothing, for any pair that is not such a quad.
   */
  const asStrip = (a: number, b: number, c: number, u: readonly number[]): boolean => {
    // `u` must hold the shared edge the other way round (b then a): one facing.
    const pa = spot(a);
    const pb = spot(b);
    let r = -1;
    for (let k = 0; k < 3; k += 1) if (spot(u[k]!) === pb && spot(u[(k + 1) % 3]!) === pa) r = k;
    if (r < 0) return false;
    const b2 = u[r]!;
    const a2 = u[(r + 1) % 3]!;
    const d = u[(r + 2) % 3]!;
    for (let k = 1; k < names.length; k += 1) {
      for (let cc = 0; cc < (sizes[k] ?? 1); cc += 1) {
        if (Math.abs(component(k, a, cc) - component(k, a2, cc)) > 1e-6) return false;
        if (Math.abs(component(k, b, cc) - component(k, b2, cc)) > 1e-6) return false;
      }
    }
    // Where d sits in a, b, c's plane, and how far off it.
    const e1 = [0, 1, 2].map((cc) => component(0, b, cc) - component(0, a, cc));
    const e2 = [0, 1, 2].map((cc) => component(0, c, cc) - component(0, a, cc));
    const w = [0, 1, 2].map((cc) => component(0, d, cc) - component(0, a, cc));
    const dot = (x: number[], y: number[]): number => x[0]! * y[0]! + x[1]! * y[1]! + x[2]! * y[2]!;
    const d11 = dot(e1, e1);
    const d12 = dot(e1, e2);
    const d22 = dot(e2, e2);
    const den = d11 * d22 - d12 * d12;
    if (!(den > 1e-12)) return false;
    const beta = (d22 * dot(w, e1) - d12 * dot(w, e2)) / den;
    const gamma = (d11 * dot(w, e2) - d12 * dot(w, e1)) / den;
    const alpha = 1 - beta - gamma;
    // Convex: the diagonals cross.
    if (!(alpha > 1e-6 && beta > 1e-6 && gamma < -1e-6)) return false;
    for (let k = 0; k < names.length; k += 1) {
      const slack = k === 0 ? 1e-5 : 1e-4;
      for (let cc = 0; cc < (sizes[k] ?? 1); cc += 1) {
        const expected = alpha * component(k, a, cc) + beta * component(k, b, cc) + gamma * component(k, c, cc);
        if (Math.abs(component(k, d, cc) - expected) > slack) return false;
      }
    }
    // The quad goes a, d, b, c; strip-shaped one way or the other.
    const long = (i: number, j: number): boolean => run(i, j) > maxSegment;
    if (long(a, d) && long(b, c) && !long(d, b) && !long(c, a)) stripQuad(a, d, b, c);
    else if (long(d, b) && long(c, a) && !long(a, d) && !long(b, c)) stripQuad(d, b, c, a);
    else return false;
    return true;
  };
  const cutRange = (start: number, end: number): void => {
    const triangles: (readonly number[])[] = [];
    for (let k = start; k + 2 < end; k += 3) triangles.push([at(k), at(k + 1), at(k + 2)]);
    const byEdge = new Map<string, number[]>();
    triangles.forEach((t, n) => {
      for (let s = 0; s < 3; s += 1) {
        const i = t[s]!;
        const j = t[(s + 1) % 3]!;
        if (run(i, j) <= maxSegment) continue;
        const key = edgeKey(i, j);
        const list = byEdge.get(key);
        if (list) list.push(n);
        else byEdge.set(key, [n]);
      }
    });
    const done = new Uint8Array(triangles.length);
    triangles.forEach((t, n) => {
      if (done[n]) return;
      done[n] = 1;
      for (let s = 0; s < 3; s += 1) {
        const a = t[s]!;
        const b = t[(s + 1) % 3]!;
        if (run(a, b) <= maxSegment) continue;
        const sharing = byEdge.get(edgeKey(a, b));
        if (!sharing || sharing.length !== 2) continue;
        const other = sharing[0] === n ? sharing[1]! : sharing[0]!;
        if (done[other]) continue;
        if (asStrip(a, b, t[(s + 2) % 3]!, triangles[other]!)) {
          done[other] = 1;
          return;
        }
      }
      split(t[0]!, t[1]!, t[2]!, 0);
    });
  };

  const ranges = geometry.groups.length > 0 ? geometry.groups : [{ start: 0, count: corners }];
  const segmented = new BufferGeometry();
  for (const range of ranges) {
    const from = out.length;
    const end = Math.min(corners, range.start + range.count);
    cutRange(range.start, end);
    if (geometry.groups.length > 0) {
      const material = (range as { materialIndex?: number }).materialIndex;
      segmented.addGroup(from, out.length - from, material);
    }
  }
  names.forEach((name, k) => {
    const attribute = geometry.getAttribute(name);
    segmented.setAttribute(name, new Float32BufferAttribute(values[k]!, sizes[k] ?? 1, attribute.normalized));
  });
  segmented.setIndex(new Uint32BufferAttribute(out, 1));
  segmented.name = geometry.name;
  segmented.userData = { ...geometry.userData };
  segmented.computeBoundingBox();
  segmented.computeBoundingSphere();
  return segmented;
}

/**
 * {@link segmentGeometryAlongGround} for **every mesh of a thing**, measured in
 * the thing's own frame (`root`'s: origin on the ground, `+Y` up) — for the
 * builder of a warped thing whose parts are authored (a glTF kit) or come from
 * helpers with no segment count, called once it is assembled and before it is
 * stood. Instanced parts and {@link keepRigidOnSphere} parts stand whole and are
 * left alone; a geometry shared at the same placement is cut once.
 */
export function segmentAlongGround(root: Object3D, maxSegment = SPHERE_WARP_MAX_SEGMENT): void {
  root.updateWorldMatrix(true, true);
  const fromWorld = new Matrix4().copy(root.matrixWorld).invert();
  const done = new Map<BufferGeometry, { readonly matrix: Matrix4; readonly cut: BufferGeometry }[]>();
  const visit = (object: Object3D): void => {
    if (object !== root && isKeptRigidOnSphere(object)) return;
    if (object instanceof Mesh && !(object instanceof InstancedMesh)) {
      const toThing = new Matrix4().multiplyMatrices(fromWorld, object.matrixWorld);
      const geometry = object.geometry as BufferGeometry;
      const known = done.get(geometry) ?? [];
      const same = known.find((entry) => entry.matrix.equals(toThing));
      if (same) object.geometry = same.cut;
      else {
        const cut = segmentGeometryAlongGround(geometry, toThing, maxSegment);
        known.push({ matrix: toThing, cut });
        done.set(geometry, known);
        object.geometry = cut;
      }
    }
    for (const child of object.children) visit(child);
  };
  visit(root);
}
