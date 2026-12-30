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
 *
 * **And its far level** (`bridge-far` in the same file): the envelope of the
 * same masonry, flat, with the stones baked into a colour map and a normal map
 * from the model up close by the same build script, laid out so they land
 * where the near model's stones are. `src/world/train/bridgeLod.ts` chooses
 * between the two by how much of the picture a bridge fills.
 */
import { modelBytes } from '../../core/modelFile';
import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  type Material,
} from 'three';
import bridgeShellUrl from '../assets/bridgeShell.glb?url';
import { readGlbImages, readGlbNodeExtras, readGlbParts } from '../style/glb';
import { markShared, toonMaterial } from '../style/materials';
import { cornersAtTheJoints } from './bridgeJoints';

/** The node the bridge is named in the `.glb`. */
const NODE = 'bridge';
/** The node its far level is named in. */
const FAR_NODE = 'bridge-far';

let bytesCache: ArrayBuffer | null = null;
const bytes = (): ArrayBuffer => (bytesCache ??= modelBytes(bridgeShellUrl));

let modelCache: BufferGeometry | null = null;
/**
 * **The canonical bridge's geometry** — `x` along the spine, `z` across it,
 * `y` up, on level ground at `y = 0`. Shared: never mutate it; bend a copy.
 *
 * The file is packed tight because it ships in the boot
 * (`art/blend/bridge_shell_export.py`): its positions are 16-bit integers that
 * the node's translation and scale carry back to metres, its texture
 * coordinates 16-bit steps of a repeat (`texcoordSteps` in the node's extras),
 * and it has no normals. Each copy of a point says instead which of that
 * point's smoothing fans it is in, in its colour's alpha — handed on here as
 * the `fan` attribute, which is all `bendGeometry` needs a normal for. The
 * colour keeps its three channels of tone.
 */
export function bridgeShellModel(): BufferGeometry {
  return (modelCache ??= readModel(NODE));
}

let farModelCache: BufferGeometry | null = null;
/**
 * **The far level's geometry**, in the same frame as {@link bridgeShellModel}
 * and packed the same way, its texture coordinates into its own atlas. Its
 * colour channels are white: the stones' tone is in the atlas.
 */
export function bridgeShellFarModel(): BufferGeometry {
  return (farModelCache ??= readModel(FAR_NODE));
}

function readModel(name: string): BufferGeometry {
  const part = readGlbParts(bytes()).get(name);
  if (!part) throw new Error(`bridgeShell: the bridge .glb has no '${name}' node.`);
  if (part.quaternion.w !== 1) throw new Error(`bridgeShell: the '${name}' node is rotated; the model must be authored in place.`);
  const steps = readGlbNodeExtras(bytes(), name)['texcoordSteps'];
  if (typeof steps !== 'number' || !(steps > 0)) throw new Error(`bridgeShell: the '${name}' node has no texcoordSteps.`);
  const packed = part.geometry;
  const position = packed.getAttribute('position');
  const uv = packed.getAttribute('uv');
  const colour = packed.getAttribute('color');
  const index = packed.getIndex();
  if (!position || !uv || !colour || colour.itemSize !== 4 || !index) {
    throw new Error('bridgeShell: the bridge .glb wants positions, texture coordinates, a four-channel colour and an index.');
  }
  const { position: t, scale: s } = part;
  const shell = cornersAtTheJoints(
    { position: Array.from(position.array), uv: Array.from(uv.array), colour: Array.from(colour.array), index: Array.from(index.array) },
    [s.x, s.y, s.z],
  );
  const count = shell.position.length / 3;
  const metres = new Float32Array(count * 3);
  const repeats = new Float32Array(count * 2);
  const tone = new Uint8Array(count * 3);
  const fan = new Uint8Array(count);
  const rawPosition = shell.position;
  const rawUv = shell.uv;
  const rawColour = shell.colour;
  for (let i = 0; i < count; i += 1) {
    metres[i * 3] = (rawPosition[i * 3] as number) * s.x + t.x;
    metres[i * 3 + 1] = (rawPosition[i * 3 + 1] as number) * s.y + t.y;
    metres[i * 3 + 2] = (rawPosition[i * 3 + 2] as number) * s.z + t.z;
    repeats[i * 2] = (rawUv[i * 2] as number) / steps;
    repeats[i * 2 + 1] = (rawUv[i * 2 + 1] as number) / steps;
    tone[i * 3] = rawColour[i * 4] as number;
    tone[i * 3 + 1] = rawColour[i * 4 + 1] as number;
    tone[i * 3 + 2] = rawColour[i * 4 + 2] as number;
    fan[i] = rawColour[i * 4 + 3] as number;
  }
  const model = new BufferGeometry();
  model.setAttribute('position', new BufferAttribute(metres, 3));
  model.setAttribute('uv', new BufferAttribute(repeats, 2));
  model.setAttribute('color', new BufferAttribute(tone, 3, true));
  model.setAttribute('fan', new BufferAttribute(fan, 1));
  model.setIndex(shell.index);
  model.computeBoundingSphere();
  return markShared(model);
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
function imageTexture(name: string, colour: boolean, tiles = true): Texture | null {
  const image = readGlbImages(bytes()).get(name);
  if (!image) throw new Error(`bridgeShell: the bridge .glb has no '${name}' image.`);
  if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
  const url = URL.createObjectURL(new Blob([image.bytes as Uint8Array<ArrayBuffer>], { type: image.mimeType }));
  const texture = new TextureLoader().load(url, () => URL.revokeObjectURL(url));
  texture.wrapS = tiles ? RepeatWrapping : ClampToEdgeWrapping;
  texture.wrapT = tiles ? RepeatWrapping : ClampToEdgeWrapping;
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

let farMaterialCache: Material | null = null;
/** The far level's stone: its baked colour and normal maps, nothing per vertex. */
export function bridgeShellFarMaterial(): Material {
  if (farMaterialCache) return farMaterialCache;
  const colour = imageTexture('bridge-far-colour', true, false);
  const normal = imageTexture('bridge-far-normal', false, false);
  farMaterialCache = markShared(
    toonMaterial(0xffffff, {
      ...(colour ? { map: colour } : {}),
      ...(normal ? { normalMap: normal, normalScale: [1, -1] as const } : {}),
    }),
  );
  return farMaterialCache;
}
