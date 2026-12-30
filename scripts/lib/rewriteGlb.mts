/**
 * **A model's parts, each made lighter, written back as the file it was.**
 *
 * `lighter` is given a part and returns it with triangles taken out. The points
 * that stay must be the model's own: their bytes are copied untouched, so
 * nothing shifts and the quantization is the one the file had.
 * `simplify-glb.mts` and `lighten-pet-clothes.mts` are what use it.
 */
import type { BufferGeometry } from 'three';
import { expandQuantizedPart, readGlbParts } from '../../src/art/style/glb.ts';
import { triangleCount } from '../../src/core/instancedLod.ts';

interface Accessor { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; min?: number[]; max?: number[] }
interface View { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; target?: number }
interface Json {
  meshes: { primitives: { attributes: Record<string, number>; indices: number; mode?: number }[] }[];
  nodes: { name?: string; mesh?: number; scale?: number[] }[];
  accessors: Accessor[];
  bufferViews: View[];
  buffers: { byteLength: number }[];
  images?: unknown[];
}

export type Lighter = (name: string, part: BufferGeometry, metresPerUnit: number) => BufferGeometry;

export function rewriteGlb(
  bytes: Buffer,
  lighter: Lighter,
  done?: (name: string, made: { readonly full: BufferGeometry; readonly simple: BufferGeometry; readonly kept: number }) => void,
): { out: Buffer; before: number; after: number } {
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength)) as Json;
  const bin = bytes.subarray(20 + jsonLength + 8);
  if (json.images) throw new Error('rewriteGlb: a model with pictures in it is not handled');

  const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const WIDTH: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const parts = readGlbParts(new Uint8Array(bytes).buffer);

  const chunks: Buffer[] = [];
  const views: View[] = [];
  const accessors: Accessor[] = [];
  let at = 0;
  function put(data: Buffer, view: Omit<View, 'buffer' | 'byteOffset' | 'byteLength'>): number {
    const padded = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
    chunks.push(padded);
    views.push({ buffer: 0, byteOffset: at, byteLength: data.length, ...view });
    at += padded.length;
    return views.length - 1;
  }

  let before = 0;
  let after = 0;
  json.meshes.forEach((mesh, m) => {
    const node = json.nodes.find((n) => n.mesh === m);
    const part = node?.name ? parts.get(node.name) : undefined;
    if (!node?.name || !part || mesh.primitives.length !== 1) throw new Error(`rewriteGlb: mesh ${m} is not one part with a name`);
    const primitive = mesh.primitives[0]!;
    const full = expandQuantizedPart(part).geometry;
    const simple = lighter(node.name, full, full === part.geometry ? part.scale.x : 1);
    before += triangleCount(full);
    after += triangleCount(simple);

    // The points kept are the model's own: find each by what it carries.
    const names = Object.keys(full.attributes);
    const key = (geometry: typeof full, i: number): string =>
      names.map((name) => { const a = geometry.getAttribute(name); return Array.from({ length: a.itemSize }, (_, c) => a.getComponent(i, c)).join(','); }).join('|');
    const source = new Map<string, number>();
    for (let i = 0; i < full.getAttribute('position').count; i += 1) if (!source.has(key(full, i))) source.set(key(full, i), i);
    const corners: number[] = [];
    const kept: number[] = [];
    const slot = new Map<number, number>();
    for (let k = 0; k < triangleCount(simple) * 3; k += 1) {
      const from = source.get(key(simple, simple.index ? simple.index.getX(k) : k));
      if (from === undefined) throw new Error(`rewriteGlb: ${node.name} came back with a point the model does not have`);
      let to = slot.get(from);
      if (to === undefined) {
        slot.set(from, (to = kept.length));
        kept.push(from);
      }
      corners.push(to);
    }

    done?.(node.name, { full, simple, kept: kept.length });

    for (const [name, index] of Object.entries(primitive.attributes)) {
      const accessor = json.accessors[index]!;
      const view = json.bufferViews[accessor.bufferView]!;
      const element = SIZE[accessor.type]! * WIDTH[accessor.componentType]!;
      const stride = view.byteStride ?? element;
      const base = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
      const step = Math.ceil(element / 4) * 4;
      const data = Buffer.alloc(kept.length * step);
      kept.forEach((from, to) => bin.copy(data, to * step, base + from * stride, base + from * stride + element));
      const next: Accessor = { ...accessor, bufferView: put(data, { target: 34962, ...(step !== element ? { byteStride: step } : {}) }), count: kept.length };
      delete next.byteOffset;
      if (accessor.min && accessor.max) {
        const read = (i: number, c: number): number => {
          const o = i * step + c * WIDTH[accessor.componentType]!;
          return accessor.componentType === 5126 ? data.readFloatLE(o) : accessor.componentType === 5122 ? data.readInt16LE(o) : data.readUInt16LE(o);
        };
        next.min = accessor.min.map((_, c) => Math.min(...kept.map((__, i) => read(i, c))));
        next.max = accessor.max.map((_, c) => Math.max(...kept.map((__, i) => read(i, c))));
      }
      primitive.attributes[name] = accessors.push(next) - 1;
    }
    const index = Buffer.alloc(corners.length * 2);
    corners.forEach((corner, i) => index.writeUInt16LE(corner, i * 2));
    primitive.indices = accessors.push({ bufferView: put(index, { target: 34963 }), componentType: 5123, count: corners.length, type: 'SCALAR' }) - 1;
    primitive.mode = 4;
  });

  json.accessors = accessors;
  json.bufferViews = views;
  json.buffers = [{ byteLength: at }];
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + at, 8);
  head.writeUInt32LE(text.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(at, 0);
  binHead.writeUInt32LE(0x004e4942, 4);
  const out = Buffer.concat([head, text, binHead, ...chunks]);
  readGlbParts(new Uint8Array(out).buffer);
  return { out, before, after };
}
