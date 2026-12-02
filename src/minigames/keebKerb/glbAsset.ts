import type { Group, Texture } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type * as HeroGlbModule from '../../art/assets/keebKerbGlb';
import type * as PetGlbModule from '../../art/assets/keebKerbLowGlb';
import { base64ToArrayBuffer } from '../../art/style/glb';
import { chunkPart } from '../../world/lazyChunks';

/**
 * **Keeb-Kerb as the 3D Artist made her** (`art/blend/KEEB_KERB_CONTRACT.md`):
 * the hero file (every look) or the pet's low-detail one, read once.
 *
 * Read with three.js's own `GLTFLoader`, not the park's synchronous reader
 * (`art/style/glb.ts`), because this file is everything that reader leaves out
 * on purpose: one skin, morph targets, and an embedded face atlas. Its image
 * decodes asynchronously whoever reads it, so the read is a promise, and the
 * game awaits it while the curtain closes, as it awaits the mini-game's own
 * chunk (`api.ts`). The bytes are a lazy chunk of their own
 * (`keebKerbGlb.ts`, `pack:keeb-kerb`), so nothing here reaches the boot, and
 * a fetch that fails is retried under a fresh URL like any other chunk's.
 */
export type KeebKerbAssetKind = 'hero' | 'pet';

export interface KeebKerbAsset {
  readonly kind: KeebKerbAssetKind;
  /** The file's scene, never shown itself: each figure clones it. */
  readonly scene: Group;
  /** The face atlas, or null when the file was read without images (a Node check). */
  readonly atlas: Texture | null;
}

const HERO_GLB = chunkPart<typeof HeroGlbModule>('keeb-kerb, the hero', 'src/art/assets/keebKerbGlb.ts', () => import('../../art/assets/keebKerbGlb'));
const PET_GLB = chunkPart<typeof PetGlbModule>('keeb-kerb, the pet', 'src/art/assets/keebKerbLowGlb.ts', () => import('../../art/assets/keebKerbLowGlb'));

/** Each file, read once for the page: every figure clones its scene. A failed read is forgotten. */
const reads = new Map<KeebKerbAssetKind, Promise<KeebKerbAsset>>();

/** Fetches the packed file and reads it, once a page. Browser only: the atlas decodes from its PNG. */
export function loadKeebKerbAsset(kind: KeebKerbAssetKind): Promise<KeebKerbAsset> {
  const known = reads.get(kind);
  if (known) return known;
  const reading = (async () => {
    const base64 = kind === 'hero' ? (await HERO_GLB.load()).KEEB_KERB_GLB_BASE64 : (await PET_GLB.load()).KEEB_KERB_LOW_GLB_BASE64;
    return readKeebKerbAsset(kind, base64ToArrayBuffer(base64), { images: true });
  })();
  reading.catch(() => {
    if (reads.get(kind) === reading) reads.delete(kind);
  });
  reads.set(kind, reading);
  return reading;
}

/**
 * Reads a Keeb-Kerb file from its bytes. With `images: false` the atlas is
 * dropped before reading (Node has no image decoder): the face primitives
 * keep their UVs and the figure draws them unmapped, which is all a check
 * measuring shape and motion needs.
 */
export async function readKeebKerbAsset(kind: KeebKerbAssetKind, bytes: ArrayBuffer, options: { images: boolean }): Promise<KeebKerbAsset> {
  const data = options.images ? bytes : withoutImages(bytes);
  const gltf = await new GLTFLoader().parseAsync(data, '');
  let atlas: Texture | null = null;
  gltf.scene.traverse((object) => {
    const material = (object as { material?: { map?: Texture | null } }).material;
    if (material && !Array.isArray(material) && material.map) atlas ??= material.map;
  });
  return { kind, scene: gltf.scene, atlas };
}

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;

/** The same `.glb` with its images, textures and samplers taken out, and nothing pointing at them. */
function withoutImages(bytes: ArrayBuffer): ArrayBuffer {
  const view = new DataView(bytes);
  if (view.getUint32(0, true) !== GLB_MAGIC) throw new Error('keebKerb glb: not a .glb');
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== CHUNK_JSON) throw new Error('keebKerb glb: the first chunk is not JSON');
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, jsonLength))) as {
    images?: unknown;
    textures?: unknown;
    samplers?: unknown;
    materials?: { pbrMetallicRoughness?: { baseColorTexture?: unknown } }[];
  };
  delete json.images;
  delete json.textures;
  delete json.samplers;
  for (const material of json.materials ?? []) delete material.pbrMetallicRoughness?.baseColorTexture;
  const raw = new TextEncoder().encode(JSON.stringify(json));
  // A chunk is padded to four bytes, JSON with spaces.
  const encoded = new Uint8Array(Math.ceil(raw.length / 4) * 4).fill(0x20);
  encoded.set(raw);
  const rest = new Uint8Array(bytes, 20 + jsonLength);
  const out = new Uint8Array(12 + 8 + encoded.length + rest.length);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, GLB_MAGIC, true);
  outView.setUint32(4, 2, true);
  outView.setUint32(8, out.length, true);
  outView.setUint32(12, encoded.length, true);
  outView.setUint32(16, CHUNK_JSON, true);
  out.set(encoded, 20);
  out.set(rest, 20 + encoded.length);
  return out.buffer;
}
