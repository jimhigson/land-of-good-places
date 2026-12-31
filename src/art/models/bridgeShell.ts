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
 * **And its far level** (`bridge-far`): the envelope of the
 * same masonry, flat, with the stones baked into a colour map and a normal map
 * from the model up close by the same build script, laid out so they land
 * where the near model's stones are. `src/world/train/bridgeLod.ts` chooses
 * between the two by how much of the picture a bridge fills.
 *
 * Each is a file of its own, cut from the authored one by `pnpm run models`.
 * The park opens with the far level, and the stones up close come after it
 * ({@link BRIDGE_NEAR_GLB}, `src/world/laterParts.ts`).
 */
import { modelBytes, modelPart, type ModelFile } from '../../core/modelFile';
import { atOnce, type Slices } from '../../core/slices';
import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  ImageLoader,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  type Material,
} from 'three';
import bridgeFarUrl from '../assets/bridgeFar.glb?url';
import bridgeNearUrl from '../assets/bridgeNear.glb?later&url';
import { readGlbImages, readGlbNodeExtras, readGlbParts } from '../style/glb';
import { holdSnow, markShared, toonMaterial } from '../style/materials';

/** The node the bridge is named in the `.glb`. */
const NODE = 'bridge';
/** The node its far level is named in. */
const FAR_NODE = 'bridge-far';

/** The bridge up close. */
export const BRIDGE_NEAR_GLB = modelPart("the bridges' stones", bridgeNearUrl);
/** What the bridge up close is made of, had from {@link BRIDGE_NEAR_GLB}. */
export type BridgeStones = ModelFile<"the bridges' stones">;

/** A level's node, and the file it is in. */
interface Level {
  readonly node: typeof NODE | typeof FAR_NODE;
  readonly bytes: ArrayBuffer;
}
let nearLevelCache: Level | null = null;
/** Kept: a file's bytes are handed out once. */
const nearLevel = (stones: BridgeStones): Level => (nearLevelCache ??= { node: NODE, bytes: stones.bytes() });
let farLevelCache: Level | null = null;
const farLevel = (): Level => (farLevelCache ??= { node: FAR_NODE, bytes: modelBytes(bridgeFarUrl) });

let modelCache: BufferGeometry | null = null;
/**
 * **The canonical bridge's geometry** — `x` along the spine, `z` across it,
 * `y` up, on level ground at `y = 0`. Shared: never mutate it; bend a copy.
 *
 * The file is packed tight (`art/blend/bridge_shell_export.py`): its positions are 16-bit integers that
 * the node's translation and scale carry back to metres, its texture
 * coordinates 16-bit steps of a repeat (`texcoordSteps` in the node's extras),
 * and it has no normals. Each copy of a point says instead which of that
 * point's smoothing fans it is in, in its colour's alpha — handed on here as
 * the `fan` attribute, which is all `bendGeometry` needs a normal for. The
 * colour keeps its three channels of tone.
 */
export function bridgeShellModel(stones: BridgeStones): BufferGeometry {
  return atOnce(bridgeShellModelInSlices(stones));
}

/** {@link bridgeShellModel}, read a bit at a time. */
export function* bridgeShellModelInSlices(stones: BridgeStones): Slices<BufferGeometry> {
  return (modelCache ??= yield* readModel(nearLevel(stones)));
}

let farModelCache: BufferGeometry | null = null;
/**
 * **The far level's geometry**, in the same frame as {@link bridgeShellModel}
 * and packed the same way, its texture coordinates into its own atlas. Its
 * colour channels are white: the stones' tone is in the atlas.
 */
export function bridgeShellFarModel(): BufferGeometry {
  return (farModelCache ??= atOnce(readModel(farLevel())));
}

/** Corners read or worked out between two looks at the clock. */
const AT_A_TIME = 512;

function* readModel({ node: name, bytes }: Level): Slices<BufferGeometry> {
  const part = readGlbParts(bytes).get(name);
  if (!part) throw new Error(`bridgeShell: the bridge .glb has no '${name}' node.`);
  if (part.quaternion.w !== 1) throw new Error(`bridgeShell: the '${name}' node is rotated; the model must be authored in place.`);
  const steps = readGlbNodeExtras(bytes, name)['texcoordSteps'];
  if (typeof steps !== 'number' || !(steps > 0)) throw new Error(`bridgeShell: the '${name}' node has no texcoordSteps.`);
  const packed = part.geometry;
  const position = packed.getAttribute('position');
  const uv = packed.getAttribute('uv');
  const colour = packed.getAttribute('color');
  const index = packed.getIndex();
  if (!position || !uv || !colour || colour.itemSize !== 4 || !index) {
    throw new Error('bridgeShell: the bridge .glb wants positions, texture coordinates, a four-channel colour and an index.');
  }
  yield;
  const { position: t, scale: s } = part;
  const count = position.count;
  const metres = new Float32Array(count * 3);
  const repeats = new Float32Array(count * 2);
  const tone = new Uint8Array(count * 3);
  const fan = new Uint8Array(count);
  const rawPosition = position.array;
  const rawUv = uv.array;
  const rawColour = colour.array;
  for (let i = 0; i < count; i += 1) {
    if (i % AT_A_TIME === AT_A_TIME - 1) yield;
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
  model.setIndex(index);
  yield;
  model.computeBoundingSphere();
  return markShared(model);
}

/** The skeleton hash the model was built from (`check:bridge-shell` compares it with the game's). */
export function bridgeShellSkeletonSha(stones: BridgeStones): string {
  const [sha, far] = [nearLevel(stones), farLevel()].map(({ node, bytes }) => readGlbNodeExtras(bytes, node)['skeletonSha256']);
  if (typeof sha !== 'string' || sha !== far) throw new Error('bridgeShell: the two levels do not say they were built from one skeleton.');
  return sha;
}

/**
 * A tiling texture for one of the `.glb`'s images, blank until {@link drawImage}
 * has decoded one into it. Outside a browser (the Node checks) there is nothing
 * to decode with, and the bridge is drawn untextured, which nothing there looks at.
 */
function blankTexture(colour: boolean, tiles = true): Texture | null {
  if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
  const texture = new Texture();
  texture.wrapS = tiles ? RepeatWrapping : ClampToEdgeWrapping;
  texture.wrapT = tiles ? RepeatWrapping : ClampToEdgeWrapping;
  // glTF's UVs run `v` down from the image's top row: no flip.
  texture.flipY = false;
  if (colour) texture.colorSpace = SRGBColorSpace;
  return markShared(texture);
}

/** `level`'s image `name`, decoded by the browser into `texture`: it is there a moment later. */
function drawImage({ bytes }: Level, name: string, texture: Texture | null): void {
  const image = readGlbImages(bytes).get(name);
  if (!image) throw new Error(`bridgeShell: the bridge .glb has no '${name}' image.`);
  if (!texture) return;
  const url = URL.createObjectURL(new Blob([image.bytes as Uint8Array<ArrayBuffer>], { type: image.mimeType }));
  new ImageLoader().load(url, (picture) => {
    texture.image = picture;
    texture.needsUpdate = true;
    URL.revokeObjectURL(url);
  });
}

interface Stone {
  readonly material: Material;
  readonly colour: Texture | null;
  readonly normal: Texture | null;
}

function stone(vertexColors: boolean, tiles: boolean): Stone {
  const colour = blankTexture(true, tiles);
  const normal = blankTexture(false, tiles);
  const material = markShared(
    toonMaterial(0xffffff, {
      ...(colour ? { map: colour } : {}),
      ...(normal ? { normalMap: normal, normalScale: [1, -1] as const } : {}),
      ...(vertexColors ? { vertexColors } : {}),
    }),
  );
  // Here, as the stones up close come after the rest of the park has been told.
  holdSnow(material, 1);
  return { material, colour, normal };
}

let nearStone: Stone | null = null;
/**
 * The stone of the bridge up close with its pictures still to come: its shader
 * can be made before they are here (`bridges.ts`' `stonesToCome`). To draw the
 * bridge with it, {@link bridgeShellMaterial}.
 */
export function bridgeShellMaterialToCome(): Material {
  return (nearStone ??= stone(true, true)).material;
}

let nearDrawn = false;
/** The bridge's stone: the grain over the per-stone tone, and the normal map's swells. */
export function bridgeShellMaterial(stones: BridgeStones): Material {
  const material = bridgeShellMaterialToCome();
  if (!nearDrawn && nearStone) {
    nearDrawn = true;
    drawImage(nearLevel(stones), 'bridge-stone-grain', nearStone.colour);
    drawImage(nearLevel(stones), 'bridge-stone-normal', nearStone.normal);
  }
  return material;
}

/** Whether the stones up close have their pictures yet, or never will. */
export function bridgeStonesDrawn(stones: BridgeStones): boolean {
  bridgeShellMaterial(stones);
  return [nearStone?.colour, nearStone?.normal].every((picture) => !picture || picture.image);
}

let farMaterialCache: Material | null = null;
/** The far level's stone: its baked colour and normal maps, nothing per vertex. */
export function bridgeShellFarMaterial(): Material {
  if (farMaterialCache) return farMaterialCache;
  const { material, colour, normal } = stone(false, false);
  drawImage(farLevel(), 'bridge-far-colour', colour);
  drawImage(farLevel(), 'bridge-far-normal', normal);
  return (farMaterialCache = material);
}
