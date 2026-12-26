import { modelBytes } from '../../core/modelFile';
import { BufferAttribute, Color, Matrix4, type BufferGeometry, type MeshToonMaterial } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import logFlumeUrl from '../../art/assets/logFlume.glb?url';
import { readGlbParts, type GlbPart } from '../../art/style/glb';
import { toonMaterial } from '../../art/style/materials';
import { FLUME_COLOURS, type FlumeNode } from './kitStyles';

/**
 * **The log flume's pieces**, modelled in Sculta (`art/sculta/log_flume.sculta`,
 * `pnpm run sculpt:log-flume`). Every piece is painted on its corners, so all
 * that stands still is one mesh, and a log is one mesh.
 */
let parts: Map<string, GlbPart> | null = null;

/** Gives every corner of `geometry` one colour, and leaves it nothing but what is drawn of it. */
export function painted(geometry: BufferGeometry, colour: number): BufferGeometry {
  const whole = geometry.index ? geometry.toNonIndexed() : geometry;
  if (whole !== geometry) geometry.dispose();
  for (const name of Object.keys(whole.attributes)) if (name !== 'position' && name !== 'normal') whole.deleteAttribute(name);
  const paint = new Float32Array(whole.getAttribute('position').count * 3);
  const mixed = new Color(colour);
  for (let i = 0; i < paint.length; i += 3) mixed.toArray(paint, i);
  whole.setAttribute('color', new BufferAttribute(paint, 3));
  return whole;
}

/** One node of the kit, painted, in its piece's own frame: +z forward, +y up. A new copy each time. */
export function flumeNode(name: FlumeNode): BufferGeometry {
  parts ??= readGlbParts(modelBytes(logFlumeUrl));
  const part = parts.get(name);
  if (!part) throw new Error(`log flume: the asset has no part named '${name}'. Re-run pnpm run sculpt:log-flume.`);
  const geometry = part.geometry.clone();
  geometry.applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
  return painted(geometry, FLUME_COLOURS[name]);
}

/** Every node of a piece, as one painted geometry. */
export function flumePiece(piece: string): BufferGeometry {
  const names = (Object.keys(FLUME_COLOURS) as FlumeNode[]).filter((name) => name.startsWith(`${piece}_`));
  return joined(names.map(flumeNode), piece);
}

export function joined(pieces: BufferGeometry[], what: string): BufferGeometry {
  const whole = mergeGeometries(pieces);
  if (!whole) throw new Error(`log flume: its ${what} would not merge`);
  for (const piece of pieces) piece.dispose();
  return whole;
}

/** The one material of everything painted. */
export function paintedMaterial(): MeshToonMaterial {
  return toonMaterial(0xffffff, { vertexColors: true });
}
