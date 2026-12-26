import { Box3, InstancedMesh, Matrix4, Mesh, MeshToonMaterial, SkinnedMesh, Vector3, type BufferGeometry, type Object3D } from 'three';
import { inkTint, isOutlineMesh, isShared } from '../../../src/art/style/materials';
import { InkMaterial, inkGeometry, inkWithRibbons } from './inkLine';

/**
 * **A whole model's ink** ({@link inkModel}): every part of it lined, not only
 * the ones somebody remembered, and a line drawn where one part passes into
 * another — an ear into a head, a scoop into a cone — which no part's own shell
 * can show.
 */

/** The line of a part nobody gave one, in metres, when nothing else in the model has one to match. */
const USUAL_WIDTH = 0.014;
/** A line is never wider than this share of a part's middle dimension: a key is not all ink. */
const MOST_OF_A_PART = 0.09;
/** A part less than this across is a detail, a bead or a rivet, and a line would only blot it. */
const TOO_SMALL = 0.03;
/** Two faces crossing at less than about 20° make no edge worth a line, and where that is changes at every turn of the mesh. */
const GRAZING = 0.94;

export interface InkModelOptions {
  /** Draw where parts meet. Off for a model whose parts slide against one another. */
  readonly joins?: boolean;
}

/**
 * Lines every solid painted part under `root` that has no line yet, and draws
 * the joins between parts that hang from the same parent (so they move as one).
 * Call it once, last, on the model as built.
 */
export function inkModel<T extends Object3D>(root: T, options: InkModelOptions = {}): T {
  root.updateMatrixWorld(true);
  const parts: { mesh: Mesh; ink: Mesh | null }[] = [];
  root.traverse((node) => {
    if (!(node instanceof Mesh) || node instanceof InstancedMesh || node instanceof SkinnedMesh) return;
    const material: unknown = node.material;
    if (!(material instanceof MeshToonMaterial) || material.transparent) return;
    parts.push({ mesh: node, ink: node.children.find((child): child is Mesh => child instanceof Mesh && isOutlineMesh(child)) ?? null });
  });
  let widest = 0;
  for (const { mesh, ink } of parts) if (ink) widest = Math.max(widest, widthOf(ink) * scaleOf(mesh));
  for (const part of parts) {
    if (part.ink) continue;
    const across = middleDimension(part.mesh);
    if (across < TOO_SMALL) continue;
    const scale = scaleOf(part.mesh);
    part.ink = new Mesh(inkGeometry(part.mesh.geometry, Math.min(widest || USUAL_WIDTH, across * MOST_OF_A_PART) / scale), new InkMaterial(inkTint((part.mesh.material as MeshToonMaterial).color.getHex())));
    part.mesh.add(part.ink);
  }
  if (options.joins === false) return root;

  const families = new Map<Object3D | null, typeof parts>();
  for (const part of parts) {
    const family = families.get(part.mesh.parent);
    if (family) family.push(part);
    else families.set(part.mesh.parent, [part]);
  }
  for (const family of families.values()) {
    if (family.length < 2) continue;
    const shapes = family.map(({ mesh }) => new Shape(mesh));
    family.forEach(({ mesh, ink }, i) => {
      if (!ink || !ink.geometry.getAttribute('ink')) return;
      const found: number[] = [];
      for (let j = i + 1; j < family.length; j += 1) if (family[j]!.ink) crossings(shapes[i]!, shapes[j]!, found);
      if (found.length === 0) return;
      // Found in the parent's frame; the part's ink is in the part's own.
      const scale = Math.cbrt(Math.abs(mesh.matrix.determinant()));
      const ribbons = chained(found, widthOf(ink) * scale);
      const inverse = new Matrix4().copy(mesh.matrix).invert();
      const point = new Vector3();
      for (let at = 0; at < ribbons.length; at += 3) point.fromArray(ribbons, at).applyMatrix4(inverse).toArray(ribbons, at);
      const was = ink.geometry;
      ink.geometry = inkWithRibbons(was, ribbons, widthOf(ink));
      if (!isShared(was)) was.dispose();
    });
  }
  return root;
}

function widthOf(ink: Mesh): number {
  return ink.geometry.getAttribute('ink')?.getX(0) ?? 0;
}

function scaleOf(mesh: Mesh): number {
  return Math.cbrt(Math.abs(mesh.matrixWorld.determinant())) || 1;
}

const _size = new Vector3();
const _scale = new Vector3();

function middleDimension(mesh: Mesh): number {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  mesh.geometry.boundingBox!.getSize(_size).multiply(_scale.setFromMatrixScale(mesh.matrixWorld));
  return [_size.x, _size.y, _size.z].sort((a, b) => a - b)[1]!;
}

/** A part's triangles in its parent's frame: nine numbers each, with their normals and extents. */
class Shape {
  readonly corners: Float32Array;
  readonly facing: Float32Array;
  readonly extent: Float32Array;
  readonly box = new Box3();
  readonly count: number;

  constructor(mesh: Mesh) {
    mesh.updateMatrix();
    const geometry = mesh.geometry as BufferGeometry;
    const position = geometry.getAttribute('position');
    const index = geometry.index;
    this.count = Math.floor((index ? index.count : position.count) / 3);
    this.corners = new Float32Array(this.count * 9);
    this.facing = new Float32Array(this.count * 3);
    this.extent = new Float32Array(this.count * 6);
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    for (let t = 0; t < this.count; t += 1) {
      [a, b, c].forEach((v, k) => {
        v.fromBufferAttribute(position, index ? index.getX(t * 3 + k) : t * 3 + k).applyMatrix4(mesh.matrix);
        v.toArray(this.corners, t * 9 + k * 3);
        this.box.expandByPoint(v);
      });
      for (let axis = 0; axis < 3; axis += 1) {
        const [p, q, r] = [a.getComponent(axis), b.getComponent(axis), c.getComponent(axis)];
        this.extent[t * 6 + axis] = Math.min(p, q, r);
        this.extent[t * 6 + 3 + axis] = Math.max(p, q, r);
      }
      b.sub(a).cross(c.sub(a)).normalize().toArray(this.facing, t * 3);
    }
  }

  /** The triangles that reach into `box`. */
  inside(box: Box3): number[] {
    const { min, max } = box;
    const found: number[] = [];
    const e = this.extent;
    for (let t = 0; t < this.count; t += 1) {
      const o = t * 6;
      if (e[o]! <= max.x && e[o + 1]! <= max.y && e[o + 2]! <= max.z && e[o + 3]! >= min.x && e[o + 4]! >= min.y && e[o + 5]! >= min.z) found.push(t); // flat-ok: extents in the model's own frame
    }
    return found;
  }
}

const _both = new Box3();
const _hits = new Float64Array(18);

/** Every segment where `one`'s and `two`'s faces cross, six numbers each, onto `out`. */
function crossings(one: Shape, two: Shape, out: number[]): void {
  _both.copy(one.box).intersect(two.box);
  if (_both.isEmpty()) return;
  const mine = one.inside(_both);
  const theirs = two.inside(_both);
  if (mine.length === 0 || theirs.length === 0) return;
  // Swept along x, so each face meets only those it could touch.
  theirs.sort((s, t) => two.extent[s * 6]! - two.extent[t * 6]!);
  let longest = 0;
  for (const t of theirs) longest = Math.max(longest, two.extent[t * 6 + 3]! - two.extent[t * 6]!);
  const [e, f] = [one.extent, two.extent];
  for (const s of mine) {
    const o = s * 6;
    let low = 0;
    let high = theirs.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (f[theirs[middle]! * 6]! < e[o]! - longest) low = middle + 1;
      else high = middle;
    }
    for (let k = low; k < theirs.length; k += 1) {
      const t = theirs[k]!;
      const p = t * 6;
      if (f[p]! > e[o + 3]!) break;
      if (f[p + 3]! < e[o]! || f[p + 1]! > e[o + 4]! || f[p + 4]! < e[o + 1]! || f[p + 2]! > e[o + 5]! || f[p + 5]! < e[o + 2]!) continue;
      const [n, m] = [one.facing, two.facing];
      if (Math.abs(n[s * 3]! * m[t * 3]! + n[s * 3 + 1]! * m[t * 3 + 1]! + n[s * 3 + 2]! * m[t * 3 + 2]!) > GRAZING) continue;
      let hits = 0;
      for (let edge = 0; edge < 3; edge += 1) {
        hits = pierce(one.corners, s * 9, edge, two.corners, t * 9, hits);
        hits = pierce(two.corners, t * 9, edge, one.corners, s * 9, hits);
      }
      if (hits < 2) continue;
      let far = 1e-12;
      let [from, to] = [-1, -1];
      for (let i = 0; i < hits; i += 1) {
        for (let j = i + 1; j < hits; j += 1) {
          const d = (_hits[i * 3]! - _hits[j * 3]!) ** 2 + (_hits[i * 3 + 1]! - _hits[j * 3 + 1]!) ** 2 + (_hits[i * 3 + 2]! - _hits[j * 3 + 2]!) ** 2;
          if (d > far) [far, from, to] = [d, i, j];
        }
      }
      if (from >= 0) out.push(_hits[from * 3]!, _hits[from * 3 + 1]!, _hits[from * 3 + 2]!, _hits[to * 3]!, _hits[to * 3 + 1]!, _hits[to * 3 + 2]!);
    }
  }
}

/** Where edge `edge` of the triangle at `o` goes through the triangle at `p`, onto the hits. */
function pierce(from: Float32Array, o: number, edge: number, face: Float32Array, p: number, hits: number): number {
  const [i, j] = [o + edge * 3, o + ((edge + 1) % 3) * 3];
  const [px, py, pz] = [from[i]!, from[i + 1]!, from[i + 2]!]; // flat-ok: a mesh corner's own components
  const [dx, dy, dz] = [from[j]! - px, from[j + 1]! - py, from[j + 2]! - pz];
  const [ax, ay, az] = [face[p]!, face[p + 1]!, face[p + 2]!];
  const [ux, uy, uz] = [face[p + 3]! - ax, face[p + 4]! - ay, face[p + 5]! - az];
  const [vx, vy, vz] = [face[p + 6]! - ax, face[p + 7]! - ay, face[p + 8]! - az];
  const [hx, hy, hz] = [dy * vz - dz * vy, dz * vx - dx * vz, dx * vy - dy * vx];
  const det = ux * hx + uy * hy + uz * hz;
  if (Math.abs(det) < 1e-15) return hits;
  const [sx, sy, sz] = [px - ax, py - ay, pz - az];
  const u = (sx * hx + sy * hy + sz * hz) / det;
  if (u < 0 || u > 1) return hits;
  const [kx, ky, kz] = [sy * uz - sz * uy, sz * ux - sx * uz, sx * uy - sy * ux];
  const v = (dx * kx + dy * ky + dz * kz) / det;
  if (v < 0 || u + v > 1) return hits;
  const w = (vx * kx + vy * ky + vz * kz) / det;
  if (w < 0 || w > 1) return hits;
  _hits[hits * 3] = px + dx * w;
  _hits[hits * 3 + 1] = py + dy * w;
  _hits[hits * 3 + 2] = pz + dz * w;
  return hits + 1;
}

/**
 * The segments strung end to end, with the steps too short to see (less than
 * the line is wide) taken out: a crossing of two fine meshes is thousands of
 * hairs otherwise.
 */
function chained(segments: readonly number[], step: number): number[] {
  const count = segments.length / 6;
  const ends = new Map<string, number[]>();
  const key = (end: number): string => {
    const o = end * 3;
    return `${Math.round(segments[o]! * 2e4)},${Math.round(segments[o + 1]! * 2e4)},${Math.round(segments[o + 2]! * 2e4)}`;
  };
  for (let end = 0; end < count * 2; end += 1) {
    const at = ends.get(key(end));
    if (at) at.push(end);
    else ends.set(key(end), [end]);
  }
  const used = new Uint8Array(count);
  const out: number[] = [];
  const [last, here] = [new Vector3(), new Vector3()];
  const walk = (start: number): void => {
    let end = start;
    last.fromArray(segments, end * 3);
    let pending = false;
    for (;;) {
      used[end >> 1] = 1;
      const far = end ^ 1;
      here.fromArray(segments, far * 3);
      pending = here.distanceTo(last) < step;
      if (!pending) {
        out.push(last.x, last.y, last.z, here.x, here.y, here.z);
        last.copy(here);
      }
      const onward = ends.get(key(far))!.find((other) => !used[other >> 1]);
      if (onward === undefined) break;
      end = onward;
    }
    if (pending && here.distanceTo(last) > step * 0.2) out.push(last.x, last.y, last.z, here.x, here.y, here.z);
  };
  // Loose ends first, so a strand is walked from one of them and not from its middle.
  for (const at of ends.values()) if (at.length === 1 && !used[at[0]! >> 1]) walk(at[0]!);
  for (let segment = 0; segment < count; segment += 1) if (!used[segment]) walk(segment * 2);
  return out;
}
