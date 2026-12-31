/**
 * **Corners for the long edges of the bridge's stones to bend at.** The model
 * was cut flat, so where a joint between two stones meets the long edge of the
 * course over it, that edge runs straight past with no corner of its own, and
 * a face as wide as the joint (3.5 cm) reaches half a metre along to its end.
 * Bent, the edge stays a straight line while the joint follows the bend, and
 * the thin face turns over. So each such edge is given a corner opposite the
 * joint, once, as the model is made ready to ship (`pnpm run models`).
 */
import { readGlb, writeGlb } from './splitGlb.mts';

/** A model's faces as they are packed: whole steps of position, and what goes with each corner. */
export interface PackedShell {
  /** Three to a corner, whole numbers of 16 bits. */
  position: number[];
  /** Two to a corner. */
  uv: number[];
  /** Red, green, blue, and the corner's smoothing fan. */
  colour: number[];
  index: number[];
}

/** A joint's face: one side no longer than this, metres, and one at least this. */
const JOINT = 0.05;
const REACH = 0.45;
/** How near the joint the long edge runs, metres. */
const BESIDE = 0.07;
/** The longest edge that is a stone's; past that it is the foundation's, under the ground. */
const STONE = 2.5;

/** `shell` with a corner on every long edge opposite a joint. `metres`: the size of a step along x, y and z. */
export function cornersAtTheJoints(shell: PackedShell, metres: readonly [number, number, number]): PackedShell {
  const position = [...shell.position];
  const uv = [...shell.uv];
  const colour = [...shell.colour];
  const index = [...shell.index];
  const at = (i: number, k: number): number => position[i * 3 + k]!;
  const point = (i: number): number => ((at(i, 0) + 32768) * 65536 + at(i, 1) + 32768) * 65536 + at(i, 2) + 32768;
  const between = (i: number, j: number): number => Math.hypot((at(i, 0) - at(j, 0)) * metres[0], (at(i, 1) - at(j, 1)) * metres[1], (at(i, 2) - at(j, 2)) * metres[2]);
  /** The corners of the face with an edge from `p` to `q`, that edge first, for each edge asked. */
  const facesWith = (edges: readonly (readonly [number, number])[]): ((p: number, q: number) => { face: number; corners: [number, number, number] } | null) => {
    const starts = new Set(edges.map(([p]) => point(p)));
    const found = new Map<string, { face: number; corners: [number, number, number] }>();
    for (let t = 0; t < index.length; t += 3) {
      for (let e = 0; e < 3; e += 1) {
        const p = index[t + e]!;
        const from = point(p);
        if (!starts.has(from)) continue;
        const q = index[t + ((e + 1) % 3)]!;
        found.set(`${from}>${point(q)}`, { face: t, corners: [p, q, index[t + ((e + 2) % 3)]!] });
      }
    }
    return (p, q) => found.get(`${point(p)}>${point(q)}`) ?? null;
  };
  /** A new corner `t` of the way from `a` to `b`. */
  const corner = (a: number, b: number, t: number, fan: number): number => {
    const mix = (from: readonly number[], size: number, k: number): number => from[a * size + k]! + (from[b * size + k]! - from[a * size + k]!) * t;
    for (let k = 0; k < 3; k += 1) position.push(Math.round(mix(position, 3, k)));
    for (let k = 0; k < 2; k += 1) uv.push(Math.round(mix(uv, 2, k)));
    for (let k = 0; k < 3; k += 1) colour.push(Math.round(mix(colour, 4, k)));
    colour.push(fan);
    return position.length / 3 - 1;
  };

  for (let pass = 0; pass < 4; pass += 1) {
    // Each joint's face [d, c, b], and the end of the joint its long edge leaves from.
    const joints: { face: number; d: number; c: number; b: number; far: boolean }[] = [];
    for (let t = 0; t < index.length; t += 3) {
      for (let e = 0; e < 3; e += 1) {
        const [d, c, b] = [index[t + e]!, index[t + ((e + 1) % 3)]!, index[t + ((e + 2) % 3)]!];
        if (between(c, b) > REACH && between(d, c) < JOINT) joints.push({ face: t, d, c, b, far: true }, { face: t, d, c, b, far: false });
      }
    }
    const beside = facesWith(joints.map(({ d, c, b, far }) => (far ? [b, c] : [d, b])));
    const long: { joint: (typeof joints)[number]; face: number; a: number; b: number; t: number }[] = [];
    for (const joint of joints) {
      const { d, c, b, far } = joint;
      const next = far ? beside(b, c) : beside(d, b);
      if (!next) continue;
      const a = next.corners[2];
      const own = far ? next.corners[0] : next.corners[1];
      const near = far ? c : d;
      let [dot, length2] = [0, 0];
      for (let k = 0; k < 3; k += 1) {
        const run = (at(own, k) - at(a, k)) * metres[k]!;
        dot += run * (at(near, k) - at(a, k)) * metres[k]!;
        length2 += run * run;
      }
      const t = length2 > 0 ? dot / length2 : 0;
      const length = Math.sqrt(length2);
      const off = Math.sqrt(Math.max(0, between(a, near) ** 2 - (t * length) ** 2));
      if (t * length > JOINT && (1 - t) * length > JOINT && length < STONE && off < BESIDE) long.push({ joint, face: next.face, a, b: own, t });
    }
    const over = facesWith(long.map(({ joint, a, b }) => (joint.far ? [b, a] : [a, b])));
    const changed = new Set<number>();
    for (const { joint, face, a, b, t } of long) {
      const { d, c, far } = joint;
      const other = far ? over(b, a) : over(a, b);
      if (!other || changed.has(joint.face) || changed.has(face) || changed.has(other.face)) continue;
      for (const f of [joint.face, face, other.face]) changed.add(f);
      const p = corner(a, b, t, 0);
      const [oa, ob] = far ? [other.corners[1], other.corners[0]] : [other.corners[0], other.corners[1]];
      const q = corner(oa, ob, t, oa === a && ob === b ? 0 : 1);
      const put = (at: number, ...corners: [number, number, number]): void => corners.forEach((i, k) => (index[at + k] = i));
      const add = (...corners: [number, number, number]): number => index.push(...corners);
      const end = joint.b;
      if (far) {
        put(face, p, c, a);
        put(joint.face, d, c, p);
        add(d, p, end);
        put(other.face, ob, q, other.corners[2]);
        add(q, oa, other.corners[2]);
      } else {
        put(face, p, a, d);
        put(joint.face, d, c, p);
        add(c, end, p);
        put(other.face, oa, q, other.corners[2]);
        add(q, ob, other.corners[2]);
      }
    }
    if (changed.size === 0) break;
  }
  return { position, uv, colour, index };
}

/** A face this low over a side at least {@link REACH} long is a sliver, metres. */
const SLIVER = 0.03;
/** How nearly in one plane two faces are, to be cut the other way across: the cosine between them. */
const FLAT = 0.9999;

/**
 * `shell` with no needless slivers. The model's flat walls were cut into faces
 * with no thought to their shape, and one 2 m long and 1 cm high turns over
 * where the bend sags by more than that: so did two on a bridge rounder than
 * the model (31 Dec 2026). Where a sliver and the face along its long side lie
 * in one plane, the two are cut the other way across. No point moves and no
 * edge is opened; there are as many faces as there were.
 */
export function sliversCutAcross(shell: PackedShell, metres: readonly [number, number, number]): PackedShell {
  const index = [...shell.index];
  const at = (i: number, k: number): number => shell.position[i * 3 + k]! * metres[k]!;
  const cross = (a: number, b: number, c: number): [number, number, number] => {
    const [ux, uy, uz] = [at(b, 0) - at(a, 0), at(b, 1) - at(a, 1), at(b, 2) - at(a, 2)];
    const [vx, vy, vz] = [at(c, 0) - at(a, 0), at(c, 1) - at(a, 1), at(c, 2) - at(a, 2)];
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  };
  const between = (i: number, j: number): number => Math.hypot(at(i, 0) - at(j, 0), at(i, 1) - at(j, 1), at(i, 2) - at(j, 2));
  const height = (a: number, b: number, c: number): number => Math.hypot(...cross(a, b, c)) / Math.max(between(a, b), between(b, c), between(c, a));
  const place = (i: number): string => shell.position.slice(i * 3, i * 3 + 3).join();
  for (let pass = 0; pass < 8; pass += 1) {
    const byEdge = new Map<string, number>();
    const joined = new Set<string>();
    for (let t = 0; t < index.length; t += 3) {
      for (let e = 0; e < 3; e += 1) {
        const [p, q] = [index[t + e]!, index[t + ((e + 1) % 3)]!];
        byEdge.set(`${p}>${q}`, t);
        joined.add(`${place(p)}>${place(q)}`);
      }
    }
    const changed = new Set<number>();
    for (let t = 0; t < index.length; t += 3) {
      if (changed.has(t)) continue;
      for (let e = 0; e < 3; e += 1) {
        const [a, c, b] = [index[t + e]!, index[t + ((e + 1) % 3)]!, index[t + ((e + 2) % 3)]!];
        const low = height(a, c, b);
        if (between(a, c) < REACH || between(a, c) < between(c, b) || between(a, c) < between(b, a) || low > SLIVER) continue;
        const beside = byEdge.get(`${c}>${a}`);
        if (beside === undefined || changed.has(beside)) continue;
        const d = [0, 1, 2].map((k) => index[beside + k]!).find((i) => i !== a && i !== c)!;
        // [a, c, b] and [c, a, d], cut from b to d instead: [a, d, b] and [d, c, b].
        const was = cross(c, a, d);
        const faces = [cross(a, d, b), cross(d, c, b)];
        const flat = faces.every((n) => (n[0] * was[0] + n[1] * was[1] + n[2] * was[2]) / (Math.hypot(...n) * Math.hypot(...was)) > FLAT);
        if (!flat || Math.min(height(a, d, b), height(d, c, b)) <= Math.min(low, height(c, a, d))) continue;
        if (joined.has(`${place(b)}>${place(d)}`) || joined.has(`${place(d)}>${place(b)}`)) continue;
        [a, d, b].forEach((i, k) => (index[t + k] = i));
        [d, c, b].forEach((i, k) => (index[beside + k] = i));
        joined.add(`${place(b)}>${place(d)}`).add(`${place(d)}>${place(b)}`);
        changed.add(t).add(beside);
        break;
      }
    }
    if (changed.size === 0) break;
  }
  return { ...shell, index };
}

/** `bytes`, a `.glb` of one packed bridge (`art/blend/bridge_shell_export.py`), with {@link cornersAtTheJoints} and {@link sliversCutAcross}. */
export function glbWithCorners(bytes: Uint8Array): Uint8Array {
  const { json, bin } = readGlb(bytes);
  const node = json.nodes[0];
  const primitive = json.meshes[0]?.primitives[0];
  const scale = node?.['scale'] as [number, number, number] | undefined;
  if (json.nodes.length !== 1 || !primitive || primitive.indices === undefined || !scale) throw new Error('bridgeJoints: wanted a .glb of one packed bridge.');
  const read = (accessor: number, wants: number, size: number): { view: number; stride: number; numbers: number[] } => {
    const from = json.accessors[accessor] as { bufferView: number; componentType: number; count: number };
    const view = json.bufferViews[from.bufferView]!;
    if (from.componentType !== wants) throw new Error(`bridgeJoints: accessor ${accessor} is of type ${from.componentType}, not ${wants}.`);
    const data = new DataView(bin.buffer, bin.byteOffset + (view.byteOffset ?? 0), view.byteLength);
    const wide = wants === BYTE ? 1 : 2;
    const stride = (view['byteStride'] as number | undefined) ?? size * wide;
    const numbers: number[] = [];
    for (let i = 0; i < from.count; i += 1) for (let k = 0; k < size; k += 1) numbers.push(get(data, wants, i * stride + k * wide));
    return { view: from.bufferView, stride, numbers };
  };
  const { POSITION, TEXCOORD_0, COLOR_0 } = primitive.attributes as { POSITION: number; TEXCOORD_0: number; COLOR_0: number };
  const own = {
    position: [POSITION, read(POSITION, SHORT, 3), 3, SHORT],
    uv: [TEXCOORD_0, read(TEXCOORD_0, SHORT, 2), 2, SHORT],
    colour: [COLOR_0, read(COLOR_0, BYTE, 4), 4, BYTE],
    index: [primitive.indices, read(primitive.indices, USHORT, 1), 1, USHORT],
  } as const;
  const shell = sliversCutAcross(cornersAtTheJoints({ position: own.position[1].numbers, uv: own.uv[1].numbers, colour: own.colour[1].numbers, index: own.index[1].numbers }, scale), scale);
  if (shell.position.length / 3 > 65535) throw new Error('bridgeJoints: more corners than a 16-bit index can name.');

  const written = new Map<number, Uint8Array>();
  for (const key of ['position', 'uv', 'colour', 'index'] as const) {
    const [accessor, { view, stride }, size, type] = own[key];
    const numbers = shell[key];
    const count = numbers.length / size;
    const bytesOf = new Uint8Array(count * stride);
    const data = new DataView(bytesOf.buffer);
    const wide = type === BYTE ? 1 : 2;
    for (let i = 0; i < numbers.length; i += 1) put(data, type, Math.floor(i / size) * stride + (i % size) * wide, numbers[i]!);
    json.accessors[accessor]!['count'] = count;
    written.set(view, bytesOf);
  }
  const chunks: Uint8Array[] = [];
  let at = 0;
  json.bufferViews.forEach((view, i) => {
    const chunk = written.get(i) ?? bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    view.byteOffset = at;
    view.byteLength = chunk.length;
    const padding = new Uint8Array((4 - (chunk.length % 4)) % 4);
    chunks.push(chunk, padding);
    at += chunk.length + padding.length;
  });
  json.buffers = [{ byteLength: at }];
  return writeGlb(json, chunks);
}

/** glTF's names for the three kinds of number the packed bridge has. */
const BYTE = 5121;
const SHORT = 5122;
const USHORT = 5123;

function get(data: DataView, type: number, at: number): number {
  return type === BYTE ? data.getUint8(at) : type === SHORT ? data.getInt16(at, true) : data.getUint16(at, true);
}

function put(data: DataView, type: number, at: number, value: number): void {
  if (type === BYTE) data.setUint8(at, value);
  else if (type === SHORT) data.setInt16(at, value, true);
  else data.setUint16(at, value, true);
}
