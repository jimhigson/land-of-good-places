/**
 * **What a physics solid covers**, for the hotel's checks (#891): a
 * collider's world bounds, read off its own shape — a box's eight corners,
 * a hull's or a mesh's own vertices — through its pose. Rapier keeps no
 * bounds a script can ask for, and a solid made from a drawing in world
 * space stands at the origin with its vertices where they are drawn, so its
 * `translation()` says nothing about where it is.
 *
 * Scripts run on Node with no bundler, so this imports with `.ts` suffixes.
 */
import { Box3, Quaternion, Vector3 } from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';

const _point = new Vector3();
const _turn = new Quaternion();
const _at = new Vector3();

/** The world box round `collider`: every corner or vertex of its shape, through its pose. `null` for a shape with neither. */
export function colliderBounds(collider: Collider): Box3 | null {
  const t = collider.translation();
  const r = collider.rotation();
  _at.set(t.x, t.y, t.z);
  _turn.set(r.x, r.y, r.z, r.w);
  const box = new Box3();
  const add = (x: number, y: number, z: number): void => {
    box.expandByPoint(_point.set(x, y, z).applyQuaternion(_turn).add(_at));
  };
  const half = collider.halfExtents?.();
  if (half && collider.shape.type === 1 /* Cuboid */) {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) add(sx * half.x, sy * half.y, sz * half.z);
    return box;
  }
  const vertices = collider.vertices?.();
  if (!vertices || vertices.length < 3) return null;
  for (let i = 0; i + 2 < vertices.length; i += 3) add(vertices[i]!, vertices[i + 1]!, vertices[i + 2]!);
  return box;
}
