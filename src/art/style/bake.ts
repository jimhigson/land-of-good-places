import { BackSide, Color, Float32BufferAttribute, Matrix4, Mesh, MeshBasicMaterial, MeshToonMaterial, type BufferGeometry, type Material, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../../core/palette';
import { toonMaterial } from './materials';
import { notToon } from './notToon';

/**
 * **A model, baked**: every painted part merged into one geometry carrying
 * its paint as vertex colour, every outline into one more, and each glow
 * colour into its own (a glow is an emissive material, which a vertex colour
 * cannot carry). A bookcase of two parts and two outlines becomes two draw
 * calls, which is what lets the reading room hold forty of them.
 */
export interface BakedModel {
  readonly body: BufferGeometry;
  readonly outline: BufferGeometry | null;
  /** Each self-lit colour, with how strongly it glows — a lamp's shade, or a softly lit doormat. */
  readonly glows: readonly { readonly colour: number; readonly intensity: number; readonly geometry: BufferGeometry }[];
}

/** `ownPaint`: its corners have colours of their own already, under `colour`. */
function coloured(geometry: BufferGeometry, transform: Matrix4, colour: Color, ownPaint = false): BufferGeometry {
  const flat = (geometry.index ? geometry.toNonIndexed() : geometry.clone()).applyMatrix4(transform);
  const own = ownPaint ? flat.getAttribute('color') : undefined;
  for (const name of Object.keys(flat.attributes)) if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name);
  const count = flat.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    colours[i * 3] = colour.r * (own?.getX(i) ?? 1);
    colours[i * 3 + 1] = colour.g * (own?.getY(i) ?? 1);
    colours[i * 3 + 2] = colour.b * (own?.getZ(i) ?? 1);
  }
  flat.setAttribute('color', new Float32BufferAttribute(colours, 3));
  return flat;
}

export function bakeModel(root: Object3D): BakedModel {
  root.updateMatrixWorld(true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const bodies: BufferGeometry[] = [];
  const outlines: BufferGeometry[] = [];
  const glows = new Map<string, { colour: number; intensity: number; list: BufferGeometry[] }>();
  root.traverse((node) => {
    if (!(node instanceof Mesh) || !node.visible) return;
    const transform = new Matrix4().multiplyMatrices(toRoot, node.matrixWorld);
    const material = node.material as Material;
    if (material instanceof MeshBasicMaterial && material.side === BackSide) {
      outlines.push(coloured(node.geometry, transform, material.color));
      return;
    }
    if (material instanceof MeshToonMaterial && material.emissive.getHex() !== 0) {
      const hex = material.color.getHex();
      const key = `${hex}:${material.emissiveIntensity}`;
      const glow = glows.get(key) ?? { colour: hex, intensity: material.emissiveIntensity, list: [] };
      glow.list.push(coloured(node.geometry, transform, material.color));
      glows.set(key, glow);
      return;
    }
    const colour = (material as Material & { color?: Color }).color ?? new Color(PALETTE.ink);
    bodies.push(coloured(node.geometry, transform, colour, material.vertexColors));
  });
  const merge = (list: BufferGeometry[]): BufferGeometry => {
    const merged = mergeGeometries(list, false);
    if (!merged) throw new Error('libraryAssets: a model would not merge');
    merged.computeBoundingSphere();
    return merged;
  };
  return {
    body: merge(bodies),
    outline: outlines.length > 0 ? merge(outlines) : null,
    glows: [...glows.values()].map(({ colour, intensity, list }) => ({ colour, intensity, geometry: merge(list) })),
  };
}

/**
 * The baked parts' materials: a white toon body under the vertex colours
 * (white being the identity of the multiply, not a paint), and the outlines'
 * back-face shell, both fresh per call so a model that fades can own its
 * opacity.
 */
export function bakedBodyMaterial(glow?: number): MeshToonMaterial {
  return toonMaterial(0xffffff, { vertexColors: true, ...(glow === undefined ? {} : { glow }) });
}

export function bakedOutlineMaterial(): MeshBasicMaterial {
  return notToon('ink', new MeshBasicMaterial({ color: 0xffffff, vertexColors: true, side: BackSide }));
}

