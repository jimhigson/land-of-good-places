import { BufferAttribute, BufferGeometry, CanvasTexture, Matrix4, Quaternion, SRGBColorSpace, Vector3 } from 'three';
import { paintedTexture } from '../../core/paintedTexture';

/**
 * A **synchronous** reader for the `.glb` files this repo authors.
 *
 * ## Why not `GLTFLoader`
 *
 * `GLTFLoader.parse()` is promise-based — it resolves on a microtask even for a
 * self-contained binary with no images and no external buffers. Every caller of
 * `createKid()` is synchronous, and there are fifteen of them: the character
 * creator (which rebuilds on every tap), the NPC crowd, four mini-games, the
 * coaster, the cat-bus arrival, and five Node check scripts. Threading a promise
 * through all of that to read a file that is already in memory would be a large
 * change with an initialisation-order bug in it, and none of it would make the
 * park better.
 *
 * So the game reads the subset of glTF it actually authors, itself, in one pass.
 * That subset is small on purpose: **meshes, their vertex attributes, and the
 * local transform of the node each one hangs off.** No materials, no textures,
 * no skins, no animations, no cameras, no scene graph deeper than one level —
 * all of which stay in code by design (see `scripts/export-kid-glb.mts`).
 *
 * ## Why this is safe to hand-roll
 *
 * Because it is checked against the real thing rather than trusted.
 * `check:character-parity` reads every authored asset **twice** — once with this
 * and once with three.js's own `GLTFLoader` — and asserts the two agree vertex
 * for vertex, and that both agree with the procedural build. A bug in here is
 * not a bug that can reach the park quietly; it is a build failure. Two
 * independent readers agreeing is the evidence, not this file looking correct.
 */

/** One mesh out of a `.glb`: its shape, and where its node sits. */
export interface GlbPart {
  readonly name: string;
  readonly geometry: BufferGeometry;
  /** The node's own local transform, decomposed. */
  readonly position: Vector3;
  readonly quaternion: Quaternion;
  readonly scale: Vector3;
}

const GLB_MAGIC = 0x46546c67; // 'glTF'
const CHUNK_JSON = 0x4e4f534a; // 'JSON'
const CHUNK_BIN = 0x004e4942; // 'BIN\0'

const COMPONENT_ARRAYS = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
} as const;

const ITEM_SIZE: Record<string, number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT4: 16,
};

/** glTF attribute name → the name three.js wants on a `BufferGeometry`. */
const ATTRIBUTE_NAMES: Record<string, string> = {
  POSITION: 'position',
  NORMAL: 'normal',
  TANGENT: 'tangent',
  TEXCOORD_0: 'uv',
  TEXCOORD_1: 'uv1',
  COLOR_0: 'color',
};

interface GltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: keyof typeof COMPONENT_ARRAYS;
  count: number;
  type: string;
  normalized?: boolean;
}

interface GltfBufferView {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}

interface GltfPrimitive {
  attributes: Record<string, number>;
  indices?: number;
  mode?: number;
}

interface GltfJson {
  meshes?: { name?: string; primitives: GltfPrimitive[] }[];
  nodes?: {
    name?: string;
    mesh?: number;
    extras?: Record<string, unknown>;
    children?: number[];
    translation?: [number, number, number];
    rotation?: [number, number, number, number];
    scale?: [number, number, number];
    matrix?: number[];
  }[];
  accessors?: GltfAccessor[];
  bufferViews?: GltfBufferView[];
  buffers?: { byteLength: number; uri?: string }[];
  images?: { name?: string; bufferView?: number; mimeType?: string }[];
}

/** Splits a `.glb` container into its JSON manifest and its binary chunk. */
function splitChunks(data: ArrayBuffer): { json: GltfJson; bin: Uint8Array } {
  const view = new DataView(data);
  if (view.getUint32(0, true) !== GLB_MAGIC) {
    throw new Error('glb: not a .glb — the file does not start with the glTF magic number.');
  }
  const version = view.getUint32(4, true);
  if (version !== 2) throw new Error(`glb: unsupported glTF container version ${version}.`);

  let json: GltfJson | null = null;
  let bin: Uint8Array | null = null;

  let at = 12;
  while (at + 8 <= data.byteLength) {
    const length = view.getUint32(at, true);
    const type = view.getUint32(at + 4, true);
    const body = new Uint8Array(data, at + 8, length);
    if (type === CHUNK_JSON) json = JSON.parse(new TextDecoder().decode(body)) as GltfJson;
    else if (type === CHUNK_BIN) bin = body;
    at += 8 + length + ((4 - (length % 4)) % 4);
  }

  if (!json) throw new Error('glb: no JSON chunk.');
  return { json, bin: bin ?? new Uint8Array(0) };
}

/**
 * Reads one accessor out of the binary chunk.
 *
 * Handles `byteStride`, which is how an exporter interleaves attributes: the
 * elements are then not adjacent, and reading them as a flat typed array
 * silently produces garbage rather than an error. `GLTFExporter` does not
 * currently interleave, but Blender's exporter is the one that will be writing
 * these files from Stage B onwards, so the stride is honoured rather than
 * assumed away.
 */
function readAccessor(json: GltfJson, bin: Uint8Array, index: number): BufferAttribute {
  const accessor = json.accessors?.[index];
  if (!accessor) throw new Error(`glb: no accessor ${index}.`);

  const itemSize = ITEM_SIZE[accessor.type];
  if (!itemSize) throw new Error(`glb: unsupported accessor type '${accessor.type}'.`);

  const Ctor = COMPONENT_ARRAYS[accessor.componentType];
  if (!Ctor) throw new Error(`glb: unsupported componentType ${accessor.componentType}.`);

  const out = new Ctor(accessor.count * itemSize);

  if (accessor.bufferView !== undefined) {
    const bufferView = json.bufferViews?.[accessor.bufferView];
    if (!bufferView) throw new Error(`glb: no bufferView ${accessor.bufferView}.`);
    if ((bufferView.buffer ?? 0) !== 0) {
      throw new Error('glb: this reader only handles the single embedded BIN buffer.');
    }

    const buffer = bin.buffer as ArrayBuffer;
    const base = bin.byteOffset + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const elementBytes = Ctor.BYTES_PER_ELEMENT;
    const stride = bufferView.byteStride ?? itemSize * elementBytes;

    if (stride === itemSize * elementBytes) {
      out.set(new Ctor(buffer, base, accessor.count * itemSize));
    } else {
      for (let i = 0; i < accessor.count; i += 1) {
        const element = new Ctor(buffer, base + i * stride, itemSize);
        out.set(element, i * itemSize);
      }
    }
  }

  const attribute = new BufferAttribute(out, itemSize, accessor.normalized === true);
  return attribute;
}

/** glTF primitive modes this reader draws. */
const TRIANGLES = 4;
const TRIANGLE_STRIP = 5;

/**
 * **A triangle strip, unrolled into the triangle list the rest of the game
 * expects** — once, at load.
 *
 * A strip spends one index per triangle where a list spends three, which is
 * how the boot-set kits ship (`art/blend/glb_strip.py`). The GL rule: triangle
 * `i` is `(s[i], s[i+1], s[i+2])` with its first two swapped on odd `i`, so
 * every triangle keeps its winding. The degenerate triangles that stitch one
 * strip to the next (a repeated index) are dropped.
 */
export function unrollTriangleStrip(strip: ArrayLike<number>, vertexCount: number): BufferAttribute {
  const out: number[] = [];
  for (let i = 0; i + 2 < strip.length; i++) {
    const a = strip[i]!;
    const b = strip[i + 1]!;
    const c = strip[i + 2]!;
    if (a === b || b === c || a === c) continue;
    if (i & 1) out.push(b, a, c);
    else out.push(a, b, c);
  }
  return new BufferAttribute(vertexCount > 65535 ? Uint32Array.from(out) : Uint16Array.from(out), 1);
}

/**
 * Every mesh in a `.glb`, keyed by its **node** name.
 *
 * Node name rather than mesh name: two nodes may point at one mesh — which is
 * exactly what the kid's mirrored parts do, five pairs of them sharing one
 * geometry — and it is the node that carries the transform and the name a
 * caller asks for. An unnamed node is an error rather than a silent `mesh_1`,
 * because something the game looks up by name having lost its name is a whole
 * class of bug this pipeline is meant to make impossible.
 */
export function readGlbParts(data: ArrayBuffer): Map<string, GlbPart> {
  const { json, bin } = splitChunks(data);
  const parts = new Map<string, GlbPart>();

  // One `BufferGeometry` per glTF mesh, so nodes sharing a mesh share it here
  // too — the file's own deduplication survives the read.
  const geometries = new Map<number, BufferGeometry>();

  const geometryFor = (meshIndex: number): BufferGeometry => {
    const cached = geometries.get(meshIndex);
    if (cached) return cached;

    const mesh = json.meshes?.[meshIndex];
    if (!mesh) throw new Error(`glb: no mesh ${meshIndex}.`);
    if (mesh.primitives.length !== 1) {
      throw new Error(
        `glb: mesh ${meshIndex} has ${mesh.primitives.length} primitives; this reader ` +
          `expects exactly one, because every part in this repo is one material.`,
      );
    }
    const primitive = mesh.primitives[0] as GltfPrimitive;
    const strip = primitive.mode === TRIANGLE_STRIP;
    if (primitive.mode !== undefined && primitive.mode !== TRIANGLES && !strip) {
      throw new Error(`glb: mesh ${meshIndex} is neither TRIANGLES nor TRIANGLE_STRIP (mode ${primitive.mode}).`);
    }
    if (strip && primitive.indices === undefined) {
      throw new Error(`glb: mesh ${meshIndex} is an unindexed strip; this reader unrolls indexed strips only.`);
    }

    const geometry = new BufferGeometry();
    for (const [gltfName, accessor] of Object.entries(primitive.attributes)) {
      const name = ATTRIBUTE_NAMES[gltfName];
      if (!name) continue;
      geometry.setAttribute(name, readAccessor(json, bin, accessor));
    }
    if (primitive.indices !== undefined) {
      const index = readAccessor(json, bin, primitive.indices);
      const vertices = geometry.getAttribute('position')?.count ?? 0;
      geometry.setIndex(strip ? unrollTriangleStrip(index.array, vertices) : index);
    }
    geometry.computeBoundingSphere();
    geometries.set(meshIndex, geometry);
    return geometry;
  };

  const matrix = new Matrix4();
  json.nodes?.forEach((node, index) => {
    if (node.mesh === undefined) return;
    const name = node.name;
    if (!name) {
      throw new Error(
        `glb: node ${index} carries a mesh but has no name. Every part has to be named ` +
          `in the modelling package — an anonymous node comes back as 'mesh_1'.`,
      );
    }

    const position = new Vector3();
    const quaternion = new Quaternion();
    const scale = new Vector3(1, 1, 1);

    if (node.matrix) {
      matrix.fromArray(node.matrix).decompose(position, quaternion, scale);
    } else {
      if (node.translation) position.fromArray(node.translation);
      if (node.rotation) quaternion.fromArray(node.rotation);
      if (node.scale) scale.fromArray(node.scale);
    }

    parts.set(name, { name, geometry: geometryFor(node.mesh), position, quaternion, scale });
  });

  return parts;
}

/** A named node with no mesh: a place, not a shape. */
export interface GlbEmpty {
  readonly name: string;
  readonly position: Vector3;
  readonly quaternion: Quaternion;
  readonly scale: Vector3;
}

/**
 * **Every named empty in a `.glb`** — the nodes with no mesh, keyed by name,
 * with their own local transform. For the places an Artist marks rather than
 * models: an attach point, a pivot, a scale one part borrows from another.
 * Only top-level empties are meaningful here: a child's transform is relative
 * to its parent, which this does not compose.
 */
export function readGlbEmpties(data: ArrayBuffer): Map<string, GlbEmpty> {
  const { json } = splitChunks(data);
  const empties = new Map<string, GlbEmpty>();
  const matrix = new Matrix4();
  json.nodes?.forEach((node) => {
    if (node.mesh !== undefined || !node.name) return;
    const position = new Vector3();
    const quaternion = new Quaternion();
    const scale = new Vector3(1, 1, 1);
    if (node.matrix) {
      matrix.fromArray(node.matrix).decompose(position, quaternion, scale);
    } else {
      if (node.translation) position.fromArray(node.translation);
      if (node.rotation) quaternion.fromArray(node.rotation);
      if (node.scale) scale.fromArray(node.scale);
    }
    empties.set(node.name, { name: node.name, position, quaternion, scale });
  });
  return empties;
}

/**
 * **A quantized part, expanded back to plain floats** — for a kit written by
 * `art/blend/glb_quantize.py` (`KHR_mesh_quantization`: 16-bit positions
 * dequantized by the node's uniform scale, byte normals).
 *
 * The positions come back in metres with the node's scale folded in, so the
 * part's `scale` is one and everything downstream — bounds, outlines, merges,
 * vertex normals — sees an ordinary geometry. A part that is already floats is
 * returned as it is.
 */
export function expandQuantizedPart(part: GlbPart): GlbPart {
  const position = part.geometry.getAttribute('position');
  if (!position || position.array instanceof Float32Array) return part;
  const { x, y, z } = part.scale;
  if (Math.abs(x - y) > 1e-12 || Math.abs(x - z) > 1e-12) {
    throw new Error(`glb: ${part.name} is quantized with a non-uniform scale; glb_quantize.py writes one step for all axes.`);
  }
  const geometry = new BufferGeometry();
  const out = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    out[i * 3] = position.getX(i) * x;
    out[i * 3 + 1] = position.getY(i) * x;
    out[i * 3 + 2] = position.getZ(i) * x;
  }
  geometry.setAttribute('position', new BufferAttribute(out, 3));
  const normal = part.geometry.getAttribute('normal');
  if (normal) {
    const n = new Float32Array(normal.count * 3);
    const v = new Vector3();
    for (let i = 0; i < normal.count; i += 1) {
      v.set(normal.getX(i), normal.getY(i), normal.getZ(i)).normalize();
      n[i * 3] = v.x;
      n[i * 3 + 1] = v.y;
      n[i * 3 + 2] = v.z;
    }
    geometry.setAttribute('normal', new BufferAttribute(n, 3));
  }
  const uv = part.geometry.getAttribute('uv');
  if (uv) geometry.setAttribute('uv', uv);
  // A byte index (a part under 256 vertices, packed narrow to ship small) is
  // widened: three's merge and weld helpers expect 16- or 32-bit indices.
  const index = part.geometry.getIndex();
  if (index) geometry.setIndex(index.array instanceof Uint8Array ? new BufferAttribute(Uint16Array.from(index.array), 1) : index);
  geometry.computeBoundingSphere();
  return { name: part.name, geometry, position: part.position.clone(), quaternion: part.quaternion.clone(), scale: new Vector3(1, 1, 1) };
}

/**
 * **The images a `.glb` carries, by name** — the encoded bytes (PNG), for the
 * one asset that ships its own textures rather than painting them on a canvas:
 * the railway bridge's stone grain and normal map (ART_DIRECTION §7's
 * exception; see `src/art/models/bridgeShell.ts`). Nothing is decoded here.
 */
export function readGlbImages(data: ArrayBuffer): Map<string, { readonly mimeType: string; readonly bytes: Uint8Array }> {
  const { json, bin } = splitChunks(data);
  const images = new Map<string, { mimeType: string; bytes: Uint8Array }>();
  json.images?.forEach((image, index) => {
    if (image.bufferView === undefined) throw new Error(`glb: image ${index} is not embedded.`);
    const view = json.bufferViews?.[image.bufferView];
    if (!view) throw new Error(`glb: no bufferView ${image.bufferView}.`);
    const name = image.name;
    if (!name) throw new Error(`glb: image ${index} has no name.`);
    images.set(name, {
      mimeType: image.mimeType ?? 'image/png',
      bytes: bin.slice(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength),
    });
  });
  return images;
}

/** The `extras` a `.glb`'s node named `name` carries — what an asset says it was built from. */
export function readGlbNodeExtras(data: ArrayBuffer, name: string): Record<string, unknown> {
  const { json } = splitChunks(data);
  const node = json.nodes?.find((n) => n.name === name);
  if (!node) throw new Error(`glb: no node named '${name}'.`);
  return node.extras ?? {};
}

/** Decodes a base64 asset module back into the bytes {@link readGlbParts} wants. */
export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  // `atob` in the browser, `Buffer` in Node — both are always present in their
  // own environment, and neither needs a polyfill or a bundler plugin.
  const binary =
    typeof atob === 'function'
      ? atob(base64)
      : (globalThis as { Buffer?: { from(s: string, e: string): { toString(e: string): string } } })
          .Buffer!.from(base64, 'base64')
          .toString('binary');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/**
 * **Z85** (ZeroMQ's base-85): five characters for every four bytes, where
 * base64 spends four for every three — so a packed asset is 6% smaller as a
 * module. The pets ship in the boot set, where that is about 7 KB
 * (`pack-glb-asset.mts`' `encoding: 'z85'`). Its 85 characters include no
 * quote and no backslash, so the text sits in a string literal as it is.
 * Length a multiple of five; a `.glb` is always a multiple of four bytes long.
 */
export const Z85_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#';

/** The bytes a {@link Z85_ALPHABET} text spells, four for every five characters. */
export function z85ToArrayBuffer(text: string): ArrayBuffer {
  const digit = new Uint8Array(128);
  for (let i = 0; i < 85; i += 1) digit[Z85_ALPHABET.charCodeAt(i)] = i;
  const view = new DataView(new ArrayBuffer((text.length / 5) * 4));
  for (let c = 0; c < text.length; c += 5) {
    let value = 0;
    for (let k = 0; k < 5; k += 1) value = value * 85 + digit[text.charCodeAt(c + k)]!;
    view.setUint32((c / 5) * 4, value);
  }
  return view.buffer;
}

/**
 * A canvas texture for a mesh whose UVs came out of a **glTF file**. Given the
 * canvas, or the painter of one that need not be kept (`core/paintedTexture.ts`).
 *
 * three.js defaults `Texture.flipY` to `true`, which is right for the whole
 * rest of this game: a `CanvasTexture` is painted with y running *down* the
 * page, and geometry built here has v running *up*, so the flip is what makes
 * the two agree. glTF stores its UVs the other way up — v runs down, top-left
 * origin — and the loader does not rewrite them, so the same default flip
 * applied to an authored mesh cancels out the wrong way and the writing comes
 * out **upside-down**. QA found exactly that on the tower's signboard
 * (6 August 2026), and the "yours" plaque had it too — it was simply harder to
 * spot on a five-letter word in a rounded panel.
 *
 * **Anything that paints words onto an asset read by {@link readGlbParts} must
 * go through here** — the failure is silent, symmetrical and looks like a
 * modelling mistake rather than a texture setting. It lives beside the reader
 * rather than in `world/hotel/` (where it was written) because the lift dial
 * the castle now shares needs it too, and a second copy of a one-line texture
 * setting is exactly the kind of duplication that comes apart quietly.
 */
export function glbCanvasTexture(canvas: HTMLCanvasElement | (() => HTMLCanvasElement)): CanvasTexture {
  const texture = typeof canvas === 'function' ? paintedTexture(canvas) : new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

/**
 * A canvas texture for a mesh whose UVs were authored by
 * `art/blend/gate_arch_build.py`'s `paint_planar_uvs` — or by its copies in
 * the reptile kits (`reptile_house_build.py`'s `paint_face_uvs`,
 * `reptile_noodle_build.py`'s head, `reptile_creatures_build.py`'s
 * `snake_face_uvs`, `reptile_stall_build.py`'s planks).
 *
 * Those scripts write `v = (hi_z − z) / height` — pre-inverted to cancel the
 * exporter's own `1 − v` — so by the time the `.glb` is read here `v` climbs
 * **with** height, the opposite of what {@link glbCanvasTexture} expects and
 * exactly what three.js's default `flipY = true` expects. Measured on the
 * shipped files (2 October 2026): `dv/dy` is **+1.18** on `rh-sign`, **+2.0**
 * on `rs-sign`, **+0.33** on `rh-head`, against **−0.82** on the hotel's
 * `tower-signboard`, which is authored the glTF way and painted through
 * {@link glbCanvasTexture}. Painting the reptile kits through that helper
 * put every snake's mouth above its eyes and turned all three sign planks
 * upside-down — the two conventions are each right for their own kits and
 * wrong for the other's, and this pair of functions is the one place that
 * says which is which.
 *
 * **Pick by how the kit was authored, never by what looks right in a
 * screenshot**: `check:reptile-house`'s painted-faces clause reads the head
 * UVs and the texture's `flipY` together and fails if the eyes land below
 * the smile.
 */
export function planarUvCanvasTexture(canvas: HTMLCanvasElement | (() => HTMLCanvasElement)): CanvasTexture {
  const texture = typeof canvas === 'function' ? paintedTexture(canvas) : new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = true;
  texture.needsUpdate = true;
  return texture;
}
