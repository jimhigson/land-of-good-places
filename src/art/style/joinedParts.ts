import { BufferAttribute, Color, Matrix4, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GlbPart } from './glb';

/** One part of a model: its name, where it stands, and a colour other than its own. */
export type JoinedPiece<Name extends string> = readonly [Name, Matrix4?, number?];

/** Parts of a `.glb`, each in its own colour and stood by its own matrix, as one shape. */
export function joinedParts<Name extends string>(parts: ReadonlyMap<string, GlbPart>, colours: Readonly<Record<Name, number>>, pieces: readonly JoinedPiece<Name>[], also: readonly BufferGeometry[] = []): BufferGeometry {
  const all = pieces.map(([name, stood, colour]) => {
    const part = parts.get(name)!;
    const shape = (part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()).applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
    for (const key of Object.keys(shape.attributes)) if (key !== 'position' && key !== 'normal') shape.deleteAttribute(key);
    if (stood) shape.applyMatrix4(stood);
    return shape.setAttribute('color', oneColour(shape.getAttribute('position').count, colour ?? colours[name]));
  });
  const whole = mergeGeometries([...all, ...also]);
  if (!whole) throw new Error(`${pieces.map(([name]) => name).join(', ')} would not join`);
  whole.computeBoundingSphere();
  return whole;
}

const tint = /* @__PURE__ */ new Color();
export function oneColour(count: number, colour: number): BufferAttribute {
  const colours = new Float32Array(count * 3);
  tint.set(colour);
  for (let i = 0; i < colours.length; i += 3) tint.toArray(colours, i);
  return new BufferAttribute(colours, 3);
}
