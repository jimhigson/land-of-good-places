import { Mesh, Vector3, type Object3D } from 'three';
import { outInMouth } from '../keebKerb/mouth';

/** Every corner of a dish, as it stands. */
export function cornersOf(thing: Object3D): readonly Vector3[] {
  const corners: Vector3[] = [];
  thing.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const position = object.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) corners.push(new Vector3().fromBufferAttribute(position, i));
  });
  return corners;
}

/** The middle of the corners' box, and how far it reaches back from there. */
export function boxOf(corners: readonly Vector3[]): { readonly middle: Vector3; readonly deep: number } {
  const low = corners[0]!.clone();
  const high = corners[0]!.clone();
  for (const corner of corners) {
    low.min(corner);
    high.max(corner);
  }
  return { middle: low.clone().add(high).multiplyScalar(0.5), deep: (high.z - low.z) / 2 };
}

/** Clear air left between a dish and his lips: this share of the mouth. */
export const ROOM = 0.94;

/**
 * The biggest, up to `most`, that a dish can be and go straight through a mouth
 * of these half sizes in metres, upright, the middle of it through the middle.
 */
export function biggestThatFits(corners: readonly Vector3[], middle: Readonly<Vector3>, half: { readonly across: number; readonly up: number }, most: number): number {
  const fits = (size: number): boolean =>
    corners.every((corner) => outInMouth(((corner.x - middle.x) * size) / half.across, ((corner.y - middle.y) * size) / half.up) <= ROOM); // flat-ok: within one dish, in its own frame
  if (fits(most)) return most;
  let low = 0;
  let high = most;
  for (let i = 0; i < 14; i += 1) {
    const size = (low + high) / 2;
    if (fits(size)) low = size;
    else high = size;
  }
  return low;
}
