/**
 * **The railway bridge, as authored**: one closed masonry shell, every stone
 * cut into its one surface, modelled once on the canonical bridge
 * (`src/world/train/bridgeCanonical.ts`) in Blender
 * (`art/blend/bridge_shell_build.py`, `pnpm run blend:bridge-shell`). The game
 * never draws it as it is: `src/world/train/bridgeDeform.ts` bends it onto
 * each crossing.
 *
 * Its material is the one in this park with **authored textures** — a tiling
 * stone grain and a normal map of soft swells, both baked by the build script
 * and carried in the `.glb` — under ART_DIRECTION §7's exception for the
 * bridge: masonry whose stones are geometry, and whose faces read as dressed
 * stone rather than flat paint. The per-stone tone is the mesh's own vertex
 * colour.
 */
import {
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  type BufferGeometry,
  type Material,
} from 'three';
import { BRIDGE_SHELL_GLB_BASE64 } from '../assets/bridgeShellGlb';
import { base64ToArrayBuffer, readGlbImages, readGlbNodeExtras, readGlbParts } from '../style/glb';
import { markShared, toonMaterial } from '../style/materials';

/** The node the bridge is named in the `.glb`. */
const NODE = 'bridge';

let bytesCache: ArrayBuffer | null = null;
const bytes = (): ArrayBuffer => (bytesCache ??= base64ToArrayBuffer(BRIDGE_SHELL_GLB_BASE64));

let modelCache: BufferGeometry | null = null;
/**
 * **The canonical bridge's geometry** — `x` along the spine, `z` across it,
 * `y` up, on level ground at `y = 0`. Shared: never mutate it; bend a copy.
 */
export function bridgeShellModel(): BufferGeometry {
  if (modelCache) return modelCache;
  const part = readGlbParts(bytes()).get(NODE);
  if (!part) throw new Error(`bridgeShell: the bridge .glb has no '${NODE}' node.`);
  if (part.position.lengthSq() > 0 || part.scale.x !== 1 || part.quaternion.w !== 1) {
    throw new Error(`bridgeShell: the '${NODE}' node carries a transform; the model must be authored in place.`);
  }
  modelCache = markShared(part.geometry);
  return modelCache;
}

/** The skeleton hash the model was built from (`check:bridge-shell` compares it with the game's). */
export function bridgeShellSkeletonSha(): string {
  const sha = readGlbNodeExtras(bytes(), NODE)['skeletonSha256'];
  if (typeof sha !== 'string') throw new Error(`bridgeShell: the '${NODE}' node has no skeletonSha256.`);
  return sha;
}

/**
 * One of the `.glb`'s images as a tiling texture. Decoded by the browser, so
 * the texture fills in a moment after the bridge is built; outside a browser
 * (the Node checks) there is nothing to decode with, and the bridge is drawn
 * untextured, which nothing there looks at.
 */
function imageTexture(name: string, colour: boolean): Texture | null {
  const image = readGlbImages(bytes()).get(name);
  if (!image) throw new Error(`bridgeShell: the bridge .glb has no '${name}' image.`);
  if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
  const url = URL.createObjectURL(new Blob([image.bytes as Uint8Array<ArrayBuffer>], { type: image.mimeType }));
  const texture = new TextureLoader().load(url, () => URL.revokeObjectURL(url));
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  // glTF's UVs run `v` down from the image's top row: no flip.
  texture.flipY = false;
  if (colour) texture.colorSpace = SRGBColorSpace;
  return markShared(texture);
}

let materialCache: Material | null = null;
/** The bridge's stone: the grain over the per-stone tone, and the normal map's swells. */
export function bridgeShellMaterial(): Material {
  if (materialCache) return materialCache;
  const grain = imageTexture('bridge-stone-grain', true);
  const normal = imageTexture('bridge-stone-normal', false);
  materialCache = markShared(
    toonMaterial(0xffffff, {
      ...(grain ? { map: grain } : {}),
      ...(normal ? { normalMap: normal, normalScale: [1, -1] as const } : {}),
      vertexColors: true,
    }),
  );
  return materialCache;
}
