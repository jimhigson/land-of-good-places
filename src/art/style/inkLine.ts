import { BackSide, Box3, BufferAttribute, BufferGeometry, Color, Matrix4, type Mesh, MeshBasicMaterial, Vector3 } from 'three';

/** EXPERIMENT. See HANDOFF-outlines.md. */

export function inkShape(source: BufferGeometry, width: number, options: { hull?: boolean; creases?: boolean; joins?: readonly (readonly [Vector3, Vector3])[] } = {}): BufferGeometry | null {
  const position = source.getAttribute('position');
  const normal = source.getAttribute('normal');
  if (!position || !normal) return null;
  const { pointOf, points, sides } = weld(source);
  const index = source.index;
  const corners = index ? index.count : position.count;
  const corner = (i: number): number => (index ? index.getX(i) : i);
  // Every edge, by its two points: the triangles' corners on each side of it.
  const edges = new Map<number, [number, number, number][]>();
  for (let t = 0; t + 2 < corners; t += 3) {
    const tri = [corner(t), corner(t + 1), corner(t + 2)] as const;
    for (let k = 0; k < 3; k += 1) {
      const [a, b, c] = [tri[k]!, tri[(k + 1) % 3]!, tri[(k + 2) % 3]!];
      const [p, q] = [pointOf[a]!, pointOf[b]!];
      if (p === q) continue;
      const key = Math.min(p, q) * points.length + Math.max(p, q);
      const at = edges.get(key);
      if (at) at.push([a, b, c]);
      else edges.set(key, [[a, b, c]]);
    }
  }
  const n = (i: number, into: Vector3): Vector3 => into.fromBufferAttribute(normal, i).normalize();
  const [u, v, w] = [new Vector3(), new Vector3(), new Vector3()];
  const lines: [number, number][] = [];
  for (const met of edges.values()) {
    if (met.length === 1) {
      const [a, b, c] = met[0]!;
      u.copy(points[pointOf[a]!]!);
      v.copy(points[pointOf[b]!]!).sub(u);
      w.copy(points[pointOf[c]!]!).sub(u);
      const out = w.addScaledVector(v, -w.dot(v) / Math.max(v.lengthSq(), 1e-12)).negate();
      if (out.lengthSq() < 1e-14) continue;
      out.normalize();
      sides[pointOf[a]!]!.push(out.clone());
      sides[pointOf[b]!]!.push(out.clone());
      continue;
    }
    const [one, two] = met as [[number, number, number], [number, number, number]];
    const p = pointOf[one[0]]!;
    const twoP = pointOf[two[0]] === p ? two[0] : two[1];
    const twoQ = pointOf[two[0]] === p ? two[1] : two[0];
    if (n(one[0], u).dot(n(twoP, v)) < CREASE && n(one[1], u).dot(n(twoQ, v)) < CREASE) lines.push([p, pointOf[one[1]]!]);
  }
  const pos: number[] = [];
  const dir: number[] = [];
  const ink: number[] = [];
  const out: number[] = [];
  if (options.hull !== false) {
    points.forEach((point, id) => {
      const reach = reachOf(sides[id]!);
      const length = reach.length();
      pos.push(point.x, point.y, point.z);
      dir.push(reach.x / length, reach.y / length, reach.z / length);
      ink.push(width * length, 0);
    });
    for (let t = 0; t + 2 < corners; t += 3) out.push(pointOf[corner(t)]!, pointOf[corner(t + 1)]!, pointOf[corner(t + 2)]!);
  }
  if (options.creases) {
    const drawn: (readonly [Vector3, Vector3])[] = [...lines.map(([p, q]) => [points[p]!, points[q]!] as const), ...(options.joins ?? [])];
    for (const [a, b] of drawn) {
      const at = pos.length / 3;
      u.copy(b).sub(a).normalize();
      for (const [point, way, side] of [[a, 1, 1], [a, 1, -1], [b, -1, -1], [b, -1, 1]] as const) {
        pos.push(point.x, point.y, point.z);
        dir.push(u.x * way, u.y * way, u.z * way);
        ink.push(width, side);
      }
      out.push(at, at + 2, at + 1, at + 2, at + 3, at + 1);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  shape.setAttribute('normal', new BufferAttribute(new Float32Array(dir), 3));
  shape.setAttribute('ink', new BufferAttribute(new Float32Array(ink), 2));
  shape.setIndex(out);
  return shape;
}

const CREASE = Math.cos((35 * Math.PI) / 180);
const LONGEST_CORNER = 2;

function weld(source: BufferGeometry): { pointOf: Uint32Array; points: Vector3[]; sides: Vector3[][] } {
  const position = source.getAttribute('position');
  const normal = source.getAttribute('normal');
  const ids = new Map<string, number>();
  const pointOf = new Uint32Array(position.count);
  const points: Vector3[] = [];
  const sides: Vector3[][] = [];
  const side = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    const key = `${Math.round(position.getX(i) * 1e4)},${Math.round(position.getY(i) * 1e4)},${Math.round(position.getZ(i) * 1e4)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = points.length;
      ids.set(key, id);
      points.push(new Vector3().fromBufferAttribute(position, i));
      sides.push([]);
    }
    pointOf[i] = id;
    side.fromBufferAttribute(normal, i).normalize();
    if (!sides[id]!.some((one) => one.dot(side) > 0.999)) sides[id]!.push(side.clone());
  }
  return { pointOf, points, sides };
}

function reachOf(at: readonly Vector3[]): Vector3 {
  const sum = new Vector3();
  for (const side of at) sum.add(side);
  if (sum.lengthSq() < 1e-6) sum.copy(at[0]!);
  sum.normalize();
  let least = 1;
  for (const side of at) least = Math.min(least, side.dot(sum));
  if (least > 0.95) return sum;
  return sum.multiplyScalar(Math.min(LONGEST_CORNER, 1 / Math.max(least, 1e-3)));
}

/** Lab only: the line's size against a view that is not the whole screen. */
export const inkScale = { value: 1 };

/** Where two drawn shapes pass through each other, as segments in `into`'s frame. */
export function joinLines(a: Mesh, b: Mesh, into: Mesh): [Vector3, Vector3][] {
  const toInto = new Matrix4().copy(into.matrixWorld).invert();
  const [ta, tb] = [trianglesOf(a, toInto), trianglesOf(b, toInto)];
  const [ba, bb] = [new Box3(), new Box3()];
  ta.forEach((t) => t.forEach((p) => ba.expandByPoint(p)));
  tb.forEach((t) => t.forEach((p) => bb.expandByPoint(p)));
  const both = ba.clone().intersect(bb);
  if (both.isEmpty()) return [];
  const box = new Box3();
  const near = (t: Triangle3): boolean => both.intersectsBox(box.setFromPoints(t as unknown as Vector3[]));
  const [na, nb] = [ta.filter(near), tb.filter(near)];
  const boxes = nb.map((t) => new Box3().setFromPoints(t as unknown as Vector3[]));
  const found: [Vector3, Vector3][] = [];
  const one = new Box3();
  for (const t of na) {
    one.setFromPoints(t as unknown as Vector3[]);
    const facing = facingOf(t);
    nb.forEach((s, i) => {
      if (!one.intersectsBox(boxes[i]!)) return;
      if (Math.abs(facing.dot(facingOf(s))) > 0.93) return;
      const hits: Vector3[] = [];
      for (const [x, y] of [[t, s], [s, t]] as const) for (let k = 0; k < 3; k += 1) {
        const hit = crossing(x[k]!, x[(k + 1) % 3]!, y);
        if (hit) hits.push(hit);
      }
      if (hits.length < 2) return;
      let [far, p, q] = [0, hits[0]!, hits[1]!];
      for (const h of hits) for (const g of hits) if (h.distanceTo(g) > far) [far, p, q] = [h.distanceTo(g), h, g];
      if (far > 1e-5) found.push([p, q]);
    });
  }
  return found;
}
const facingOf = (t: Triangle3): Vector3 => new Vector3().subVectors(t[1], t[0]).cross(new Vector3().subVectors(t[2], t[0])).normalize();
type Triangle3 = readonly [Vector3, Vector3, Vector3];
function trianglesOf(mesh: Mesh, toInto: Matrix4): Triangle3[] {
  const m = new Matrix4().multiplyMatrices(toInto, mesh.matrixWorld);
  const position = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.index;
  const at = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(m));
  const list: Triangle3[] = [];
  const count = index ? index.count : position.count;
  const c = (i: number): Vector3 => at[index ? index.getX(i) : i]!;
  for (let t = 0; t + 2 < count; t += 3) list.push([c(t), c(t + 1), c(t + 2)]);
  return list;
}
function crossing(p: Vector3, q: Vector3, t: Triangle3): Vector3 | null {
  const e1 = new Vector3().subVectors(t[1], t[0]);
  const e2 = new Vector3().subVectors(t[2], t[0]);
  const d = new Vector3().subVectors(q, p);
  const h = new Vector3().crossVectors(d, e2);
  const det = e1.dot(h);
  if (Math.abs(det) < 1e-14) return null;
  const s = new Vector3().subVectors(p, t[0]);
  const u = s.dot(h) / det;
  if (u < 0 || u > 1) return null;
  const k = s.cross(e1);
  const v = d.dot(k) / det;
  if (v < 0 || u + v > 1) return null;
  const w = e2.dot(k) / det;
  return w < 0 || w > 1 ? null : new Vector3().copy(p).addScaledVector(d, w);
}

export class InkMaterial extends MeshBasicMaterial {
  readonly mode: string;
  constructor(colour: number | Color, mode = "screen") {
    super({ color: colour, side: BackSide });
    this.mode = mode;
  }
  override customProgramCacheKey(): string {
    return `ink-${this.mode}`;
  }
  override onBeforeCompile(shader: { vertexShader: string; uniforms: Record<string, unknown> }): void {
    shader.uniforms['inkScale'] = inkScale;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 normalInk;\nattribute vec2 ink;\nuniform float inkScale;`.replace('attribute vec3 normalInk;\n', ''))
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          mat3 inkModel = mat3(modelViewMatrix);
          float wide = ink.x * pow(abs(determinant(inkModel)), 1.0 / 3.0);
          float unit = inkScale * gl_Position.w / projectionMatrix[1][1];
          ${this.mode === 'screen' ? 'wide = clamp(wide, min(3.0 * wide, INK_MIN * unit), INK_MAX * unit);' : ''}
          if (ink.y == 0.0) {
            vec3 out3 = normalize(normalMatrix * normal);
            vec2 out2 = out3.xy / max(length(out3.xy), 1e-4);
            mvPosition.xy += out2 * wide * smoothstep(0.0, 0.25, length(out3.xy));
          } else {
            vec3 along = normalize(inkModel * normal);
            vec2 seen = along.xy * -mvPosition.z + mvPosition.xy * along.z;
            seen /= max(length(seen), 1e-6);
            float half_ = wide * 0.5;
            mvPosition.xyz *= 1.0 - (wide * 0.6) / max(-mvPosition.z, 1e-3);
            mvPosition.xy += vec2(-seen.y, seen.x) * ink.y * half_ - seen * half_;
          }
          gl_Position = projectionMatrix * mvPosition;
        }`,
      )
      .replace(/INK_MIN/g, (0.0018).toFixed(5))
      .replace(/INK_MAX/g, (0.0065).toFixed(5));
  }
}
