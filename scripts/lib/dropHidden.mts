import { readFileSync, writeFileSync } from 'node:fs';

/**
 * Where somebody looking at a thing can be: heights of the eye above and below
 * it, degrees, and how far round from its front.
 */
export interface SeenFrom {
  readonly low: number;
  readonly high: number;
  readonly round: number;
}

interface Part {
  readonly name: string;
  readonly at: readonly number[];
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly index: Uint32Array;
}

/**
 * **Drops every triangle nobody can ever see** from a file of plain shapes: the
 * insides of parts pushed into one another, undersides, and the backs of what
 * hangs on a wall. Parts called `thing_…` stand together and hide each other.
 *
 * Each triangle is looked at from all over where an eye can be ({@link SeenFrom},
 * `null` leaves a thing whole), at several points on it, and is kept if any of
 * them is in plain sight. What is just peeping out may be kept or lost by a
 * hair, never a whole face. +Z of the file's own frame is the thing's front, +Y up.
 */
export function dropHidden(path: string, seenFrom: (thing: string) => SeenFrom | null): Map<string, readonly [before: number, after: number]> {
  const parts = read(path);
  const counts = new Map<string, readonly [number, number]>();
  const kept: Part[] = [];
  for (const thing of new Set(parts.map(({ name }) => name.split('_')[0]!))) {
    const own = parts.filter(({ name }) => name.split('_')[0] === thing);
    const whole = own.map(({ index }) => index.length / 3).reduce((a, b) => a + b, 0);
    const from = seenFrom(thing);
    const left = from ? seen(own, looks(from)) : own;
    counts.set(thing, [whole, left.map(({ index }) => index.length / 3).reduce((a, b) => a + b, 0)]);
    kept.push(...left);
  }
  write(path, kept);
  return counts;
}

/** Ways to look from, evenly over the part of the sky `from` allows: unit vectors towards the eye. */
function looks({ low, high, round }: SeenFrom): number[][] {
  const found: number[][] = [];
  const MANY = 420;
  for (let i = 0; i < MANY; i += 1) {
    const y = 1 - (2 * (i + 0.5)) / MANY;
    const turn = i * Math.PI * (3 - Math.sqrt(5));
    const flat = Math.sqrt(1 - y * y);
    const [x, z] = [Math.sin(turn) * flat, Math.cos(turn) * flat];
    const up = (Math.asin(y) * 180) / Math.PI;
    if (up >= low && up <= high && Math.abs((Math.atan2(x, z) * 180) / Math.PI) <= round) found.push([x, y, z]);
  }
  return found;
}

const SPOTS = [[1 / 3, 1 / 3], [0.06, 0.06], [0.88, 0.06], [0.06, 0.88], [0.47, 0.06], [0.06, 0.47], [0.47, 0.47], [0.2, 0.2], [0.6, 0.2], [0.2, 0.6]] as const;

function seen(parts: readonly Part[], ways: readonly number[][]): Part[] {
  // Every triangle of the thing: a corner and two edges.
  const all: number[] = [];
  for (const { at, position, index } of parts) {
    for (let t = 0; t < index.length; t += 3) {
      const p = [0, 1, 2].map((k) => [0, 1, 2].map((c) => position[index[t + k]! * 3 + c]! + at[c]!));
      all.push(...p[0]!, ...[0, 1, 2].map((c) => p[1]![c]! - p[0]![c]!), ...[0, 1, 2].map((c) => p[2]![c]! - p[0]![c]!));
    }
  }
  const tris = new Float64Array(all);
  const blocked = (o: readonly number[], d: readonly number[], own: number): boolean => {
    for (let k = 0; k < tris.length; k += 9) {
      if (k === own) continue;
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = [tris[k]!, tris[k + 1]!, tris[k + 2]!, tris[k + 3]!, tris[k + 4]!, tris[k + 5]!, tris[k + 6]!, tris[k + 7]!, tris[k + 8]!];
      const px = d[1]! * cz - d[2]! * cy;
      const py = d[2]! * cx - d[0]! * cz;
      const pz = d[0]! * cy - d[1]! * cx;
      const det = bx * px + by * py + bz * pz;
      if (Math.abs(det) < 1e-12) continue;
      const tx = o[0]! - ax;
      const ty = o[1]! - ay;
      const tz = o[2]! - az;
      const u = (tx * px + ty * py + tz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = ty * bz - tz * by;
      const qy = tz * bx - tx * bz;
      const qz = tx * by - ty * bx;
      const v = (d[0]! * qx + d[1]! * qy + d[2]! * qz) / det;
      if (v < 0 || u + v > 1) continue;
      if ((cx * qx + cy * qy + cz * qz) / det > 1e-5) return true;
    }
    return false;
  };
  let k = -9;
  return parts.flatMap((part): Part[] => {
    const keep: number[] = [];
    for (let t = 0; t < part.index.length; t += 3) {
      k += 9;
      const e = tris.subarray(k, k + 9);
      const n = [e[4]! * e[8]! - e[5]! * e[7]!, e[5]! * e[6]! - e[3]! * e[8]!, e[3]! * e[7]! - e[4]! * e[6]!];
      const size = Math.hypot(...n);
      if (size < 1e-9) continue;
      const facing = ways.filter((d) => (d[0]! * n[0]! + d[1]! * n[1]! + d[2]! * n[2]!) / size > 0.05);
      const inSight = SPOTS.some(([u, v]) => {
        const o = [0, 1, 2].map((c) => e[c]! + u * e[3 + c]! + v * e[6 + c]! + (n[c]! / size) * 1e-4);
        return facing.some((d) => !blocked(o, d, k));
      });
      if (inSight) keep.push(part.index[t]!, part.index[t + 1]!, part.index[t + 2]!);
    }
    return keep.length > 0 ? [only(part, keep)] : [];
  });
}

/** `part` with just the triangles `index` names, and just their corners. */
function only(part: Part, index: readonly number[]): Part {
  const now = new Map<number, number>();
  for (const i of index) if (!now.has(i)) now.set(i, now.size);
  const pick = (from: Float32Array): Float32Array => Float32Array.from([...now.keys()].flatMap((i) => [from[i * 3]!, from[i * 3 + 1]!, from[i * 3 + 2]!]));
  return { ...part, position: pick(part.position), normal: pick(part.normal), index: Uint32Array.from(index, (i) => now.get(i)!) };
}

function read(path: string): Part[] {
  const file = readFileSync(path);
  const long = file.readUInt32LE(12);
  const json = JSON.parse(file.toString('utf8', 20, 20 + long));
  const start = 20 + long + 8;
  const take = (id: number): Float32Array | Uint32Array => {
    const accessor = json.accessors[id];
    const view = json.bufferViews[accessor.bufferView];
    const width = accessor.type === 'VEC3' ? 3 : 1;
    const at = start + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const size = accessor.componentType === 5123 ? 2 : 4;
    const stride = view.byteStride ?? width * size;
    const into = accessor.componentType === 5126 ? new Float32Array(accessor.count * width) : new Uint32Array(accessor.count * width);
    for (let i = 0; i < accessor.count; i += 1) {
      for (let c = 0; c < width; c += 1) {
        const o = at + i * stride + c * size;
        into[i * width + c] = accessor.componentType === 5126 ? file.readFloatLE(o) : size === 2 ? file.readUInt16LE(o) : file.readUInt32LE(o);
      }
    }
    return into;
  };
  return json.nodes
    .filter((node: { mesh?: number }) => node.mesh !== undefined)
    .map((node: { name: string; mesh: number; translation?: number[]; rotation?: unknown; scale?: unknown }) => {
      if (node.rotation || node.scale) throw new Error(`${path}: '${node.name}' is turned or scaled`);
      const [prim] = json.meshes[node.mesh].primitives;
      return { name: node.name, at: node.translation ?? [0, 0, 0], position: take(prim.attributes.POSITION), normal: take(prim.attributes.NORMAL), index: take(prim.indices) } as Part;
    });
}

function write(path: string, parts: readonly Part[]): void {
  const blobs: Buffer[] = [];
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  let at = 0;
  const put = (data: Float32Array | Uint32Array, type: 'VEC3' | 'SCALAR'): number => {
    const blob = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    bufferViews.push({ buffer: 0, byteOffset: at, byteLength: blob.length });
    accessors.push({ bufferView: bufferViews.length - 1, componentType: data instanceof Float32Array ? 5126 : 5125, count: data.length / (type === 'VEC3' ? 3 : 1), type });
    blobs.push(blob);
    at += blob.length;
    return accessors.length - 1;
  };
  const meshes = parts.map(({ position, normal, index }) => ({ primitives: [{ attributes: { POSITION: put(position, 'VEC3'), NORMAL: put(normal, 'VEC3') }, indices: put(index, 'SCALAR'), mode: 4 }] }));
  const nodes = parts.map(({ name, at: translation }, mesh) => ({ name, mesh, translation }));
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, accessors, bufferViews, buffers: [{ byteLength: at }] };
  let text = JSON.stringify(json);
  text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4);
  const head = Buffer.alloc(20);
  const long = Buffer.byteLength(text);
  head.write('glTF', 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + long + 8 + at, 8);
  head.writeUInt32LE(long, 12);
  head.write('JSON', 16);
  const middle = Buffer.alloc(8);
  middle.writeUInt32LE(at, 0);
  middle.write('BIN\0', 4);
  writeFileSync(path, Buffer.concat([head, Buffer.from(text), middle, ...blobs]));
}
