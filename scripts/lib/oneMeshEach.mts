import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';

/**
 * A Sculta `.glb` with the parts that `partOf` calls the same put into one mesh,
 * each still a whole shape of its own in it. A union would cut them where they
 * cross, into more triangles; a mesh each costs the file half a kilobyte apiece.
 * Of several files, all goes into one. `hidden` says which triangles are never seen, by the way they face
 * and where their middle is, and those go.
 */
interface Gltf {
  readonly asset: unknown;
  readonly nodes: readonly { readonly name: string; readonly mesh: number; readonly matrix?: unknown; readonly translation?: number[]; readonly rotation?: number[]; readonly scale?: number[] }[];
  readonly meshes: readonly { readonly primitives: readonly { readonly attributes: { readonly POSITION: number; readonly NORMAL: number }; readonly indices: number }[] }[];
  readonly accessors: readonly { readonly bufferView: number; readonly byteOffset?: number; readonly componentType: number; readonly count: number }[];
  readonly bufferViews: readonly { readonly byteOffset?: number; readonly byteStride?: number }[];
}
const FLOAT = 5126;
const SHORT = 5123;

export function oneMeshEach(glbs: Buffer | readonly Buffer[], partOf: (name: string) => string, hidden?: (name: string, facing: Vector3, middle: Vector3) => boolean): Buffer {
  const parts = new Map<string, { position: number[]; normal: number[]; index: number[] }>();
  for (const glb of glbs instanceof Buffer ? [glbs] : glbs) {
    const jsonLong = glb.readUInt32LE(12);
    const gltf = JSON.parse(glb.toString('utf8', 20, 20 + jsonLong)) as Gltf;
    const bin = 20 + jsonLong + 8;
    const read = (index: number, type: number, each: number): number[] => {
      const { bufferView, byteOffset = 0, componentType, count } = gltf.accessors[index]!;
      const view = gltf.bufferViews[bufferView]!;
      if (componentType !== type || view.byteStride !== undefined) throw new Error('oneMeshEach: not laid out as Sculta lays it out');
      const at = bin + (view.byteOffset ?? 0) + byteOffset;
      return Array.from({ length: count * each }, (_, i) => (type === FLOAT ? glb.readFloatLE(at + i * 4) : glb.readUInt16LE(at + i * 2)));
    };
    for (const { name, mesh, matrix, translation = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1] } of gltf.nodes) {
      const { primitives } = gltf.meshes[mesh]!;
      if (matrix || primitives.length !== 1) throw new Error(`oneMeshEach: ${name} is not a plain part`);
      // Two parts of one shape share it, each stood by its own node.
      const stood = new Matrix4().compose(new Vector3().fromArray(translation), new Quaternion().fromArray(rotation), new Vector3().fromArray(scale));
      if (stood.determinant() <= 0) throw new Error(`oneMeshEach: ${name} is inside out`);
      const turned = new Matrix3().getNormalMatrix(stood);
      const each = (values: number[], move: (at: Vector3) => Vector3): number[] => values.flatMap((_, i) => (i % 3 ? [] : move(new Vector3().fromArray(values, i)).toArray()));
      const { attributes, indices } = primitives[0]!;
      const whole = parts.get(partOf(name)) ?? { position: [], normal: [], index: [] };
      const before = whole.position.length / 3;
      whole.position.push(...each(read(attributes.POSITION, FLOAT, 3), (at) => at.applyMatrix4(stood)));
      whole.normal.push(...each(read(attributes.NORMAL, FLOAT, 3), (way) => way.applyMatrix3(turned).normalize()));
      whole.index.push(...read(indices, SHORT, 1).map((i) => i + before));
      parts.set(partOf(name), whole);
    }
  }

  for (const [name, part] of hidden ? parts : []) {
    const [a, b, c] = [0, 1, 2].map(() => new Vector3()) as [Vector3, Vector3, Vector3];
    const kept: number[] = [];
    for (let i = 0; i < part.index.length; i += 3) {
      const corners = part.index.slice(i, i + 3);
      [a, b, c].forEach((at, k) => at.fromArray(part.position, corners[k]! * 3));
      const middle = a.clone().add(b).add(c).divideScalar(3);
      if (!hidden!(name, b.sub(a).cross(c.sub(a)).normalize(), middle)) kept.push(...corners);
    }
    const used = [...new Set(kept)];
    const now = new Map(used.map((old, i) => [old, i]));
    const pick = (values: readonly number[]): number[] => used.flatMap((i) => values.slice(i * 3, i * 3 + 3));
    parts.set(name, { position: pick(part.position), normal: pick(part.normal), index: kept.map((i) => now.get(i)!) });
  }

  const chunks: Buffer[] = [];
  const accessors: object[] = [];
  const bufferViews: object[] = [];
  let long = 0;
  const add = (data: Buffer, accessor: object): number => {
    bufferViews.push({ buffer: 0, byteOffset: long, byteLength: data.length });
    const padded = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
    chunks.push(padded);
    long += padded.length;
    return accessors.push({ bufferView: bufferViews.length - 1, ...accessor }) - 1;
  };
  const meshes = [...parts].map(([name, { position, normal, index }]) => {
    const side = (pick: (...values: number[]) => number): number[] => [0, 1, 2].map((axis) => position.filter((_, i) => i % 3 === axis).reduce((a, b) => pick(a, b)));
    const vectors = { componentType: FLOAT, count: position.length / 3, type: 'VEC3' };
    const POSITION = add(Buffer.from(Float32Array.from(position).buffer), { ...vectors, min: side(Math.min), max: side(Math.max) });
    const NORMAL = add(Buffer.from(Float32Array.from(normal).buffer), vectors);
    const indices = add(Buffer.from(Uint16Array.from(index).buffer), { componentType: SHORT, count: index.length, type: 'SCALAR' });
    return { name, primitives: [{ attributes: { POSITION, NORMAL }, indices, mode: 4 }] };
  });
  const nodes = meshes.map(({ name }, mesh) => ({ name, mesh }));
  const json = Buffer.from(JSON.stringify({ asset: { version: '2.0', generator: 'sculta' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, accessors, bufferViews, buffers: [{ byteLength: long }] }));
  const text = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, ' ')]);
  const head = (length: number, kind: string): Buffer => {
    const out = Buffer.alloc(8);
    out.writeUInt32LE(length, 0);
    out.write(kind, 4, 'latin1');
    return out;
  };
  const body = Buffer.concat([head(text.length, 'JSON'), text, head(long, 'BIN\0'), ...chunks]);
  const start = Buffer.alloc(12);
  start.write('glTF', 0, 'latin1');
  start.writeUInt32LE(2, 4);
  start.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([start, body]);
}
