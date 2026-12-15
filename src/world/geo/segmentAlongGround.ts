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
 * (by default the geometry's own, `+Y` up) — is halved, and the halves again,
 * until none is. Whether an edge is halved depends on that edge alone, so the
 * two triangles either side of it cut it at the same new vertex and no crack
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
  const middleOf = (i: number, j: number): number => {
    const key = i < j ? i * 4294967296 + j : j * 4294967296 + i;
    const known = middles.get(key);
    if (known !== undefined) return known;
    const m = vertices;
    vertices += 1;
    names.forEach((_, k) => {
      const size = sizes[k] ?? 1;
      const list = values[k]!;
      let length = 0;
      for (let c = 0; c < size; c += 1) {
        const value = (list[i * size + c]! + list[j * size + c]!) / 2;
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

  const out: number[] = [];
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
      const mab = middleOf(a, b);
      const mbc = middleOf(b, c);
      const mca = middleOf(c, a);
      split(a, mab, mca, next);
      split(mab, b, mbc, next);
      split(mca, mbc, c, next);
      split(mab, mbc, mca, next);
    } else if (ab && bc) {
      const mab = middleOf(a, b);
      const mbc = middleOf(b, c);
      split(mab, b, mbc, next);
      split(a, mab, mbc, next);
      split(a, mbc, c, next);
    } else if (bc && ca) {
      const mbc = middleOf(b, c);
      const mca = middleOf(c, a);
      split(mca, mbc, c, next);
      split(a, b, mbc, next);
      split(a, mbc, mca, next);
    } else if (ca && ab) {
      const mca = middleOf(c, a);
      const mab = middleOf(a, b);
      split(a, mab, mca, next);
      split(mab, b, c, next);
      split(mab, c, mca, next);
    } else if (ab) {
      const m = middleOf(a, b);
      split(a, m, c, next);
      split(m, b, c, next);
    } else if (bc) {
      const m = middleOf(b, c);
      split(a, b, m, next);
      split(a, m, c, next);
    } else {
      const m = middleOf(c, a);
      split(a, b, m, next);
      split(m, b, c, next);
    }
  };

  const ranges = geometry.groups.length > 0 ? geometry.groups : [{ start: 0, count: corners }];
  const segmented = new BufferGeometry();
  for (const range of ranges) {
    const from = out.length;
    const end = Math.min(corners, range.start + range.count);
    for (let k = range.start; k + 2 < end; k += 3) split(at(k), at(k + 1), at(k + 2), 0);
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
