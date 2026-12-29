/**
 * **Keeb-Kerb's two files, from checks to four quarters**: `pnpm run quarter:keeb-kerb`.
 *
 * The Artist's body for the game (`keebKerb.glb`) carried a pink and yellow
 * checkerboard. This cuts it afresh: upright, along the edge already down his
 * middle, and level, through the middle of his body. Each triangle is given
 * the quarter it is in (`quarterAt` in `minigames/keebKerb/look.ts`), what the
 * checks had split is joined again, and the triangles only they needed go. An
 * arm is the quarter it grows out of.
 *
 * The pet's body (`keebKerbLow.glb`) is that same one thinned much further,
 * its face's edge kept round, rather than the Artist's own low one, whose face
 * had corners.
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
import { MOUTH_MORPH } from '../src/minigames/keebKerb/mouth.ts';
import { type Corner, opening, type Triangle, WIDE, withMouth } from './lib/keebMouth.mts';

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
/** The hollow of his mouth, and his tongue. */
const INSIDE = { mouth: [0.5, 0, 0.5], tongue: [0, 0.5, 0.5] } as const;
/** A body triangle's slot, by its part (`lib/keebMouth.mts`). */
const keyOf = (part: number): readonly number[] => (part === 6 ? INSIDE.mouth : part === 7 ? INSIDE.tongue : KEYS[part]!);
/** How far the game's thinned body may be off the Artist's, body widths. */
const THIN = 0.0012;
/** The pet's body and face: how many triangles, no more than its own had; and how far apart the kept points of its face's edge are. */
const PET_TRIANGLES = 530;
const PET_FACE_EDGE = 0.075;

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
  meshes: { name: string; primitives: Primitive[]; extras: { targetNames: string[] }; weights: number[] }[];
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

/** A {@link Corner}'s numbers, one after another. */
const FIELDS = [['POSITION', 3], ['NORMAL', 3], ['TEXCOORD_0', 2], ['cheekPuff', 3], ['cheekPuffNormal', 3], ['inhale', 3], ['inhaleNormal', 3], [MOUTH_MORPH, 3], ['mouthOpenNormal', 3]] as const;
const at = (corner: Corner): string => `${corner[0]!.toFixed(5)},${corner[1]!.toFixed(5)},${corner[2]!.toFixed(5)}`;
const edge = (a: Corner, b: Corner): string => [at(a), at(b)].sort().join('|');

/** Where the edge from `a` to `b` crosses `level`, the same from either end. */
function crossing(a: Corner, b: Corner, level: number): Corner {
  const [from, to] = at(a) < at(b) ? [a, b] : [b, a];
  const t = (level - from[1]!) / (to[1]! - from[1]!);
  const out = from.map((v, k) => v + (to[k]! - v) * t);
  out[1] = level;
  const long = Math.hypot(out[3]!, out[4]!, out[5]!);
  for (const k of [3, 4, 5]) out[k]! /= long;
  return out;
}

/** His body and face with the level cut made, every triangle in its part. */
function cut(body: readonly Corner[], face: readonly (readonly Corner[])[], level: number): Triangle[] {
  const out: Triangle[] = [];
  const crosses = (a: Corner, b: Corner): boolean => (a[1]! - level) * (b[1]! - level) < 0 && Math.min(Math.abs(a[1]! - level), Math.abs(b[1]! - level)) > 1e-6;
  const add = (a: Corner, b: Corner, c: Corner): void => {
    out.push({ corners: [a, b, c], part: quarterAt(a[0]! + b[0]! + c[0]!, (a[1]! + b[1]! + c[1]!) / 3 - level) });
  };
  const sewn = new Set<string>();
  for (let t = 0; t < body.length; t += 3) {
    const v = [body[t]!, body[t + 1]!, body[t + 2]!] as const;
    for (const k of [0, 1, 2]) sewn.add(edge(v[k]!, v[(k + 1) % 3]!));
    // Turned so that `a` is alone on its side of the cut, or nothing crosses.
    const alone = [0, 1, 2].find((k) => crosses(v[k]!, v[(k + 1) % 3]!) && crosses(v[k]!, v[(k + 2) % 3]!));
    const single = [0, 1, 2].find((k) => crosses(v[k]!, v[(k + 1) % 3]!));
    const turned = alone ?? single;
    if (turned === undefined) {
      add(...v);
      continue;
    }
    const [a, b, c] = [v[turned]!, v[(turned + 1) % 3]!, v[(turned + 2) % 3]!];
    const ab = crossing(a, b, level);
    if (alone === undefined) {
      // `c` is on the cut itself.
      add(a, ab, c);
      add(ab, b, c);
    } else {
      const ac = crossing(a, c, level);
      add(a, ab, ac);
      add(ab, b, c);
      add(ab, c, ac);
    }
  }
  // His face is not cut, but where the cut meets its edge it gets the same corner.
  for (const [k, half] of face.entries()) {
    for (let t = 0; t < half.length; t += 3) {
      const v = [half[t]!, half[t + 1]!, half[t + 2]!] as const;
      const split = [0, 1, 2].find((i) => sewn.has(edge(v[i]!, v[(i + 1) % 3]!)) && crosses(v[i]!, v[(i + 1) % 3]!));
      if (split === undefined) {
        out.push({ corners: v, part: 4 + k });
        continue;
      }
      const [a, b, c] = [v[split]!, v[(split + 1) % 3]!, v[(split + 2) % 3]!];
      const ab = crossing(a, b, level);
      out.push({ corners: [a, ab, c], part: 4 + k }, { corners: [ab, b, c], part: 4 + k });
    }
  }
  return out;
}

/** The same shape with fewer triangles: no more than `off` from it, or as few as `target`, keeping every corner `keep` holds. */
function thinned(triangles: readonly Triangle[], off: number, target: number, keep: ReadonlySet<string>): Triangle[] {
  const known = new Map<string, number>();
  const corners: { corner: Corner; part: number }[] = [];
  const index = new Uint32Array(triangles.length * 3);
  for (const [t, { corners: three, part }] of triangles.entries()) {
    for (const [k, corner] of three.entries()) {
      const key = `${part}|${Array.from(corner, (v) => v.toFixed(4)).join()}`;
      if (!known.has(key)) {
        known.set(key, corners.length);
        corners.push({ corner, part });
      }
      index[t * 3 + k] = known.get(key)!;
    }
  }
  const places = Float32Array.from(corners.flatMap(({ corner }) => [...corner.subarray(0, 3)]));
  // Minding its shading, and how its cheeks and mouth move.
  const minded = Float32Array.from(corners.flatMap(({ corner }) => [...corner.subarray(3, 6), ...corner.subarray(8, 11), ...corner.subarray(14, 17), ...corner.subarray(20, 23)]));
  const locks = Uint8Array.from(corners, ({ corner }) => (keep.has(at(corner)) ? 1 : 0));
  const [thin] = MeshoptSimplifier.simplifyWithAttributes(index, places, 3, minded, 12, [0.02, 0.02, 0.02, 1, 1, 1, 1, 1, 1, 1, 1, 1], locks, target * 3, off, ['LockBorder', 'ErrorAbsolute']);
  return Array.from({ length: thin.length / 3 }, (_, t) => {
    const [a, b, c] = [corners[thin[t * 3]!]!, corners[thin[t * 3 + 1]!]!, corners[thin[t * 3 + 2]!]!];
    return { corners: [a.corner, b.corner, c.corner], part: a.part };
  });
}

/** Of the corners his face shares with his body, enough to keep its edge round: about `apart` from one to the next. */
function faceEdge(triangles: readonly Triangle[], apart: number): Set<string> {
  const onBody = new Set(triangles.filter(({ part }) => part < 4).flatMap(({ corners }) => corners.map(at)));
  const round = new Map<string, Corner>();
  for (const { corners, part } of triangles) if (part >= 4) for (const corner of corners) if (onBody.has(at(corner))) round.set(at(corner), corner);
  const middle = [...round.values()].reduce((sum, corner) => sum + corner[1]!, 0) / round.size;
  const ordered = [...round.values()].filter((corner) => corner[0]! >= -1e-6).sort((a, b) => Math.atan2(a[0]!, a[1]! - middle) - Math.atan2(b[0]!, b[1]! - middle));
  const kept = new Set<string>();
  let last: Corner | null = null;
  // Down his left side, and the same again on his right.
  for (const corner of ordered) {
    if (last && corner !== ordered.at(-1) && Math.hypot(...[0, 1, 2].map((k) => corner[k]! - last![k]!)) < apart) continue;
    for (const [key, other] of round) if (Math.abs(Math.abs(other[0]!) - corner[0]!) < 1e-3 && Math.abs(other[1]! - corner[1]!) < 1e-3) kept.add(key);
    last = corner;
  }
  return kept;
}

/** The game's cut body, before it is thinned: the pet's is made from it too. */
let whole: Triangle[] = [];

// The slots' keys, with the four quarters in place of the two checks.
const personas = `${DIR}/keebKerbPersonas.json`;
const row = (name: string, key: readonly number[]): string => `    "${name}": [\n${key.map((v) => `      ${v.toFixed(1)}`).join(',\n')}\n    ],\n`;
const rows = QUARTERS.map((name, k) => row(name, KEYS[k]!)).join('');
const inside = Object.entries(INSIDE).map(([name, key]) => row(name, key)).join('');
const table = readFileSync(personas, 'utf8').replace(/ {4}"checkA": \[[^\]]*\],\n {4}"checkB": \[[^\]]*\],\n/, rows);
writeFileSync(personas, table.includes('"tongue": [') ? table : table.replace('    "face": [\n', `${inside}    "face": [\n`));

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
    for (const [c, v] of keyOf(quarter).entries()) colours[vertex * 4 + c] = Math.round(v * 65535);
  };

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

  // Room for the shape key his mouth opens by.
  const body = json.meshes.find((mesh) => mesh.name.startsWith('keebKerb-body'))!;
  body.extras.targetNames.push(MOUTH_MORPH);
  body.weights.push(0);
  for (const { targets } of body.primitives) {
    const made = [{ min: [0, 0, 0], max: [0, 0, 0] }, {}].map((bounds) => json.accessors.push({ componentType: 5126, count: 0, type: 'VEC3', ...bounds }) - 1);
    targets!.push({ POSITION: made[0]!, NORMAL: made[1]! });
  }
  // The body, and his face in it.
  const primitives = json.meshes.find((mesh) => mesh.name.startsWith('keebKerb-body'))!.primitives;
  const fieldsOf = ({ attributes, targets }: Primitive): number[] =>
    [attributes.POSITION!, attributes.NORMAL!, attributes.TEXCOORD_0!, ...targets!.flatMap((target) => [target.POSITION!, target.NORMAL!])];
  if (file === 'keebKerb.glb') {
    const soups = primitives.map((primitive) => {
      const fields = fieldsOf(primitive).map(read);
      return Array.from(read(primitive.indices), (i) => {
        const corner = new Float32Array(WIDE);
        let k = 0;
        for (const [f, [, width]] of FIELDS.entries()) for (let c = 0; c < width; c++) corner[k++] = fields[f]![i * width + c] ?? 0;
        return corner;
      });
    });
    whole = cut(soups[0]!, soups.slice(1), json.nodes.find(({ name }) => name === 'middle')!.translation![1]!);
  }
  const opened = opening(whole, file === 'keebKerb.glb');
  for (const { corners } of whole) for (const corner of corners) opened.move(corner);
  const before = primitives.map(({ indices }) => json.accessors[indices]!.count / 3);
  const triangles =
    file === 'keebKerb.glb'
      ? withMouth([...thinned(whole.filter(({ part }) => part < 4), THIN, 0, new Set()), ...whole.filter(({ part }) => part >= 4)], opened, 32, [0.35, 0.7], 0.04)
      : withMouth(thinned(whole, 1, PET_TRIANGLES, faceEdge(whole, PET_FACE_EDGE)), opened, 12, [0.5], 0.09);
  const after = primitives.map((primitive, p) => {
    const mine = triangles.filter(({ part }) => (p === 0 ? part < 4 || part > 5 : part === 3 + p));
    const known = new Map<string, number>();
    const corners: { corner: Corner; part: number }[] = [];
    const index: number[] = [];
    for (const { corners: three, part } of mine) {
      for (const corner of three) {
        const key = `${part}|${Array.from(corner, (v) => v.toFixed(4)).join()}`;
        if (!known.has(key)) {
          known.set(key, corners.length);
          corners.push({ corner, part });
        }
        index.push(known.get(key)!);
      }
    }
    let k = 0;
    for (const [f, accessor] of fieldsOf(primitive).entries()) {
      const width = FIELDS[f]![1];
      fresh.set(accessor, Float32Array.from(corners.flatMap(({ corner }) => [...corner.subarray(k, k + width)])));
      k += width;
    }
    // Every corner of him hangs on the one joint, and a half of his face is all one slot: as the first said.
    for (const name of ['COLOR_0', 'JOINTS_0', 'WEIGHTS_0']) {
      const old = read(primitive.attributes[name]!);
      const out = new (old.constructor as Float32ArrayConstructor)(corners.length * 4);
      for (let i = 0; i < corners.length; i++) out.set(old.subarray(0, 4), i * 4);
      if (name === 'COLOR_0' && p === 0) for (const [i, { part }] of corners.entries()) paintSlot(out, i, part);
      fresh.set(primitive.attributes[name]!, out);
    }
    fresh.set(primitive.indices, Uint16Array.from(index));
    json.accessors[primitive.indices]!.componentType = 5123;
    json.accessors[primitive.indices]!.count = index.length;
    for (const accessor of [...Object.values(primitive.attributes), ...primitive.targets!.flatMap((target) => Object.values(target))]) json.accessors[accessor]!.count = corners.length;
    return mine.length;
  });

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
    accessor.bufferView = add(asBytes(data), json.accessors[index]!.type === 'SCALAR' ? 34963 : 34962);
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
  console.log(`${file}: his body, eyes and mouth ${before.join(' + ')} triangles to ${after.join(' + ')}; ${Math.round(bytes.length / 1024)} KB to ${Math.round(out.length / 1024)} KB`);
}
