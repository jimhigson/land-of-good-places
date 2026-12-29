/**
 * **Keeb-Kerb's two files, from checks to four quarters**: `pnpm run quarter:keeb-kerb`.
 *
 * The Artist cut the old pink and yellow checkerboard into his body
 * (`keebKerb.glb` and `keebKerbLow.glb`), and two of its edges run right round
 * him: one upright, down his middle, and one level, through his face. This
 * keeps those two and lets the rest go: each triangle of his body is given the
 * quarter it is in (`quarterAt` in `minigames/keebKerb/look.ts`), what the
 * other edges had split is joined again, and the triangles only they needed go.
 * An arm is the quarter it grows out of.
 *
 * Like the Artist's export, the files carry slots, not colours: `look.ts` says
 * what colour a quarter is. The slots' keys are `keebKerbPersonas.json`'s.
 *
 * It reads the files as they were at {@link FROM}, so it can be run again.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { QUARTERS, quarterAt } from '../src/minigames/keebKerb/look.ts';

/** The last commit with the checkerboard in the files. */
const FROM = '6c8ee81ec';
const DIR = 'src/art/assets';
/** Each quarter's slot key, in `QUARTERS`' order: channels of 0, 0.5 or 1, as every slot's. */
const KEYS = [
  [1, 0, 1],
  [1, 1, 0],
  [0, 1, 0],
  [0.5, 0, 0],
] as const;
/** The level edge right round him as the Artist cut it, body widths above his soles. */
const LEVEL = 0.46837;
/** How far the thinned body may be off the Artist's, body widths; and vertices this near the level line are put on it. */
const THIN = 0.0012;
const SNAP = 0.015;

type Reals = Float32Array | Uint32Array | Uint16Array | Uint8Array;
interface Accessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
  normalized?: boolean;
  min?: number[];
  max?: number[];
  sparse?: { count: number; indices: { bufferView: number; byteOffset?: number; componentType: number }; values: { bufferView: number; byteOffset?: number } };
}
interface Primitive {
  attributes: Record<string, number>;
  indices: number;
  targets?: Record<string, number>[];
}
interface Gltf {
  nodes: { name: string; mesh?: number; translation?: number[] }[];
  meshes: { name: string; primitives: Primitive[] }[];
  accessors: Accessor[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number; target?: number }[];
  buffers: { byteLength: number }[];
  images?: { bufferView: number }[];
}

const ARRAYS = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array } as const;
const WIDTH: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function reals(bin: Uint8Array, start: number, count: number, componentType: number): Reals {
  const Kind = ARRAYS[componentType as keyof typeof ARRAYS];
  return new Kind(bin.slice(start, start + count * Kind.BYTES_PER_ELEMENT).buffer);
}

await MeshoptSimplifier.ready;

// The slots' keys, with the four quarters in place of the two checks.
const personas = `${DIR}/keebKerbPersonas.json`;
const rows = QUARTERS.map((name, k) => `    "${name}": [\n${KEYS[k]!.map((v) => `      ${v.toFixed(1)}`).join(',\n')}\n    ],\n`).join('');
writeFileSync(personas, readFileSync(personas, 'utf8').replace(/ {4}"checkA": \[[^\]]*\],\n {4}"checkB": \[[^\]]*\],\n/, rows));

for (const file of ['keebKerb.glb', 'keebKerbLow.glb']) {
  const bytes = new Uint8Array(execFileSync('git', ['show', `${FROM}:${DIR}/${file}`], { maxBuffer: 1 << 26 }));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))) as Gltf;
  const bin = bytes.slice(28 + jsonLength);

  const startOf = (bufferView: number, byteOffset = 0): number => (json.bufferViews[bufferView]!.byteOffset ?? 0) + byteOffset;
  const read = (index: number): Reals => {
    const a = json.accessors[index]!;
    const width = WIDTH[a.type]!;
    const values =
      a.bufferView === undefined ? new ARRAYS[a.componentType as keyof typeof ARRAYS](a.count * width) : reals(bin, startOf(a.bufferView, a.byteOffset), a.count * width, a.componentType);
    if (a.sparse) {
      const at = reals(bin, startOf(a.sparse.indices.bufferView, a.sparse.indices.byteOffset), a.sparse.count, a.sparse.indices.componentType);
      const to = reals(bin, startOf(a.sparse.values.bufferView, a.sparse.values.byteOffset), a.sparse.count * width, a.componentType);
      for (const [k, i] of at.entries()) for (let c = 0; c < width; c++) values[i * width + c] = to[k * width + c]!;
    }
    return values;
  };
  /** What replaces an accessor's numbers. Everything else is copied as it is. */
  const fresh = new Map<number, Reals>();

  const paintSlot = (colours: Reals, vertex: number, quarter: number): void => {
    for (const [c, v] of KEYS[quarter]!.entries()) colours[vertex * 4 + c] = Math.round(v * 65535);
  };

  let before = 0;
  let after = 0;
  // The arms: each whole sleeve is the quarter its root is in.
  for (const node of json.nodes) {
    if (!node.name.startsWith('keebKerb-arm-')) continue;
    const { attributes } = json.meshes[node.mesh!]!.primitives[0]!;
    const colours = read(attributes.COLOR_0!);
    for (let i = 0; i < colours.length / 4; i++) {
      const sleeve = colours[i * 4]! > 60000 && colours[i * 4 + 1]! > 60000 && colours[i * 4 + 2]! < 5000;
      if (sleeve) paintSlot(colours, i, quarterAt(node.translation![0]!, -1));
    }
    fresh.set(attributes.COLOR_0!, colours);
  }

  // The body.
  const [body, ...face] = json.meshes.find((mesh) => mesh.name.startsWith('keebKerb-body'))!.primitives as [Primitive, ...Primitive[]];
  const at = read(body.attributes.POSITION!);
  const accessors = [...Object.values(body.attributes), ...body.targets!.flatMap((target) => Object.values(target))];
  const values = accessors.map((index) => ({ index, width: WIDTH[json.accessors[index]!.type]!, old: index === body.attributes.POSITION ? at : read(index) }));
  // His face goes with the edge it is sewn to.
  const place3 = (values: Reals, i: number): string => values.slice(i, i + 3).join();
  const moved = new Set<string>();
  for (let i = 0; i < at.length; i += 3) {
    if (Math.abs(at[i + 1]! - LEVEL) >= SNAP) continue;
    moved.add(place3(at, i));
    at[i + 1] = LEVEL;
  }
  for (const { attributes } of face) {
    const sewn = read(attributes.POSITION!);
    for (let i = 0; i < sewn.length; i += 3) if (moved.has(place3(sewn, i))) sewn[i + 1] = LEVEL;
    fresh.set(attributes.POSITION!, sewn);
  }
  const indices = read(body.indices);
  before = indices.length / 3;
  // One vertex for each place in each quarter.
  const known = new Map<string, number>();
  const rows: { from: number; quarter: number }[] = [];
  const joined = new Uint32Array(indices.length);
  for (let t = 0; t < indices.length; t += 3) {
    const corners = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
    const middle = (c: number): number => corners.reduce((sum, i) => sum + at[i * 3 + c]!, 0) / 3;
    const quarter = quarterAt(middle(0), middle(1) - LEVEL);
    for (const [k, from] of corners.entries()) {
      const key = `${quarter}|${values.filter(({ index }) => index !== body.attributes.COLOR_0).map(({ old, width }) => Array.from(old.subarray(from * width, (from + 1) * width), (v) => v.toFixed(4)).join()).join('|')}`;
      let to = known.get(key);
      if (to === undefined) {
        to = rows.length;
        known.set(key, to);
        rows.push({ from, quarter });
      }
      joined[t + k] = to;
    }
  }
  const gather = ({ old, width }: { old: Reals; width: number }, picked: readonly { from: number }[]): Reals => {
    const out = new (old.constructor as Float32ArrayConstructor)(picked.length * width);
    for (const [to, { from }] of picked.entries()) out.set(old.subarray(from * width, (from + 1) * width), to * width);
    return out;
  };
  // Thinned where only the old checks' edges had cut it, minding its shading and how its cheeks and mouth move.
  const minded = values.filter(({ index }) => index === body.attributes.NORMAL || body.targets!.some((target) => target.POSITION === index));
  const attributes = new Float32Array(rows.length * minded.length * 3);
  for (const [m, one] of minded.entries()) {
    const packed = gather(one, rows);
    for (let i = 0; i < rows.length; i++) for (let c = 0; c < 3; c++) attributes[(i * minded.length + m) * 3 + c] = packed[i * 3 + c]!;
  }
  const weights = minded.flatMap(({ index }) => new Array<number>(3).fill(index === body.attributes.NORMAL ? 0.02 : 1));
  const [thin] = MeshoptSimplifier.simplifyWithAttributes(
    joined, gather(values.find(({ index }) => index === body.attributes.POSITION)!, rows) as Float32Array, 3, attributes, minded.length * 3, weights, null, 0, THIN, ['LockBorder', 'ErrorAbsolute'],
  );
  after = thin.length / 3;
  const used = [...new Set(thin)];
  const place = new Map(used.map((old, to) => [old, to]));
  const kept = used.map((old) => rows[old]!);
  for (const one of values) {
    const out = gather(one, kept);
    if (one.index === body.attributes.COLOR_0) for (const [i, { quarter }] of kept.entries()) paintSlot(out, i, quarter);
    fresh.set(one.index, out);
    json.accessors[one.index]!.count = kept.length;
  }
  fresh.set(body.indices, Uint16Array.from(thin, (old) => place.get(old)!));
  json.accessors[body.indices]!.count = thin.length;
  json.accessors[body.indices]!.componentType = 5123;

  // Written again: every accessor's numbers one after another, whole, then the pictures.
  const views: Gltf['bufferViews'] = [];
  const chunks: Uint8Array[] = [];
  let length = 0;
  const add = (data: Uint8Array, target?: number): number => {
    views.push({ buffer: 0, byteOffset: length, byteLength: data.length, ...(target === undefined ? {} : { target }) });
    const padded = new Uint8Array((data.length + 3) & ~3);
    padded.set(data);
    chunks.push(padded);
    length += padded.length;
    return views.length - 1;
  };
  const asBytes = (data: Reals): Uint8Array => new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const copyOf = (index: number): Uint8Array => bin.slice(startOf(index), startOf(index) + json.bufferViews[index]!.byteLength);
  for (const [index, accessor] of json.accessors.entries()) {
    const data = fresh.get(index);
    if (!data) {
      const target = accessor.bufferView === undefined ? undefined : json.bufferViews[accessor.bufferView]!.target;
      if (accessor.bufferView !== undefined) accessor.bufferView = add(copyOf(accessor.bufferView), target);
      if (accessor.sparse) {
        accessor.sparse.indices.bufferView = add(copyOf(accessor.sparse.indices.bufferView));
        accessor.sparse.values.bufferView = add(copyOf(accessor.sparse.values.bufferView));
      }
      continue;
    }
    delete accessor.sparse;
    delete accessor.byteOffset;
    if (accessor.min && accessor.max) {
      const width = WIDTH[accessor.type]!;
      for (let c = 0; c < width; c++) {
        const column = Array.from({ length: accessor.count }, (_, i) => data[i * width + c]!);
        accessor.min[c] = Math.min(...column);
        accessor.max[c] = Math.max(...column);
      }
    }
    accessor.bufferView = add(asBytes(data), index === body.indices ? 34963 : 34962);
  }
  for (const image of json.images ?? []) image.bufferView = add(copyOf(image.bufferView));
  json.bufferViews = views;
  json.buffers = [{ byteLength: length }];

  const raw = new TextEncoder().encode(JSON.stringify(json));
  const text = new Uint8Array((raw.length + 3) & ~3).fill(0x20);
  text.set(raw);
  const out = new Uint8Array(28 + text.length + length);
  const head = new DataView(out.buffer);
  for (const [k, word] of [0x46546c67, 2, out.length, text.length, 0x4e4f534a].entries()) head.setUint32(k * 4, word, true);
  out.set(text, 20);
  head.setUint32(20 + text.length, length, true);
  head.setUint32(24 + text.length, 0x004e4942, true);
  let to = 28 + text.length;
  for (const chunk of chunks) {
    out.set(chunk, to);
    to += chunk.length;
  }
  writeFileSync(`${DIR}/${file}`, out);
  console.log(`${file}: his body ${before} triangles to ${after}, ${at.length / 3} vertices to ${kept.length}; ${Math.round(bytes.length / 1024)} KB to ${Math.round(out.length / 1024)} KB`);
}
