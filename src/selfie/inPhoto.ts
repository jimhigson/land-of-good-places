import { Box3, Sphere, type Object3D, type Vector3 } from 'three';
import { SIGHTS } from '../state';
import { HALF_FRAME, PHOTO_ASPECT } from './photoShape';

/** By this much of 255 in any colour a pixel is another. */
const ANOTHER = 24;

/** The share of the pixels of `a` that `b` has otherwise. */
function shareThatDiffers(a: HTMLCanvasElement, b: HTMLCanvasElement): number {
  const [one, two] = [a, b].map((picture) => picture.getContext('2d')!.getImageData(0, 0, picture.width, picture.height).data) as [Uint8ClampedArray, Uint8ClampedArray];
  let other = 0;
  for (let i = 0; i < one.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(one[i + c]! - two[i + c]!) > ANOTHER)) other += 1;
  return other / (one.length / 4);
}

/** `draw`, with none of `objects` in the scene. Taken out rather than made invisible: `itemCull` says what is visible, and would say so again. */
function without<T>(objects: readonly Object3D[], draw: () => T): T {
  const out = objects.flatMap((object) => {
    const among = object.parent?.children;
    const at = among?.indexOf(object) ?? -1;
    if (!among || at < 0) return [];
    among.splice(at, 1);
    return [{ object, among, at }];
  });
  try {
    return draw();
  } finally {
    for (const { object, among, at } of out.reverse()) among.splice(at, 0, object);
  }
}

/**
 * **What can really be seen in a photo**: a thing is in it if the same picture without the thing is another one, by at
 * least its `share` of the pixels. So behind a wall, behind her head, out of the frame or a speck far off, it is not.
 * `picture` is the photo, small; `again` draws it once more, with the shadows it had: a shadow is not the thing.
 */
export function whatShows(
  scene: Object3D,
  picture: HTMLCanvasElement,
  again: () => HTMLCanvasElement,
  things: readonly { readonly id: string; readonly seen: readonly string[]; readonly share: number }[],
): string[] {
  return things.flatMap(({ id, seen, share }) => {
    const objects = seen.flatMap((name) => scene.getObjectByName(name) ?? []).filter(drawn);
    return objects.length > 0 && without(objects, () => shareThatDiffers(picture, again())) > share ? [id] : [];
  });
}

/** Her head and hair are this much of the picture's half-width, each side of the middle. */
const HEAD = 0.42;
/** This much of it beside her head is enough of a sight, and no sight is looked for further off than this many times its own size. */
const ENOUGH = 0.2;
const NEAR_ENOUGH = 1.7;

/** Where the sights are that `from` is close to. */
export function sightsNear(scene: Object3D, from: Vector3): readonly Sphere[] {
  return SIGHTS.flatMap((name) => {
    const object = scene.getObjectByName(name);
    if (!object || !drawn(object)) return [];
    const ball = new Box3().setFromObject(object).getBoundingSphere(new Sphere());
    return ball.center.distanceTo(from) < ball.radius * NEAR_ENOUGH + 4 ? [ball] : [];
  });
}

/** How well a sight shows beside her head, 0 to 1, in a picture taken from `reach` along `way` from her face. */
export function besideHer(sight: Sphere, face: Vector3, way: Vector3, side: Vector3, reach: number): number {
  const from = sight.center.clone().sub(face);
  const depth = reach - from.dot(way);
  // In front of the lens is behind the camera; and she may stand under an arch, so close that it is all round her.
  if (depth < reach) return 0;
  const half = (HALF_FRAME * PHOTO_ASPECT * depth) / reach;
  const middle = from.dot(side) / half;
  const wide = (sight.radius * 0.6) / half;
  const strip = (low: number, high: number): number => Math.max(0, Math.min(high, middle + wide) - Math.max(low, middle - wide));
  return Math.min(1, Math.max(strip(HEAD, 1), strip(-1, -HEAD)) / Math.min(ENOUGH, wide * 1.6));
}

function drawn(object: Object3D): boolean {
  for (let at: Object3D | null = object; at; at = at.parent) if (!at.visible) return false;
  return true;
}
