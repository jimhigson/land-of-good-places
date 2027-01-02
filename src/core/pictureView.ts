import { Vector4, type Vector2, type WebGLRenderer } from 'three';

/**
 * **Which of the screen's pictures is being drawn, and how big it is.**
 *
 * The one canvas can hold more than one picture of the park, each in its own
 * part of it (`game/views/`: two players side by side). Every picture is drawn
 * with the renderer's viewport on its own part, so a shader works in 0..1 of
 * *its* picture and never knows there is another. What a pass keeps between
 * the steps of one picture (the ink line's hidden picture, the mist's small
 * one) it keeps **one of for each view**, so two views of different sizes
 * never resize each other's twice a frame.
 *
 * With one view this is always view 0 and the whole canvas: nothing changes.
 */
export const drawing = {
  /** The view being drawn, counted from 0. Set by the frame's own loop over its views (`game/render/ParkRender.ts`). */
  view: 0,
  /**
   * **The only part of this picture that is drawn on**, or null for all of
   * it: left, bottom, right and top in the picture's own -1..1 (the camera's
   * own, before the divide). Two players' angled split lays each picture
   * over the whole screen and draws it only over the box round its own
   * child's part (`game/views/AngledSplit.ts`): what chooses the things to
   * draw need not choose what is outside that box (`world/itemCull.ts`).
   */
  part: null as Float32Array | null,
};

/**
 * A lens that sees only `part` of what the lens `p` sees (`drawing.part`),
 * into `out`: the same picture, cut down to that part and stretched over the
 * whole of -1..1. Both are a projection matrix's sixteen numbers.
 */
export function narrowed(p: ArrayLike<number>, part: ArrayLike<number>, out: Float32Array | number[]): Float32Array | number[] {
  const wide = Math.max(1e-6, part[2]! - part[0]!);
  const tall = Math.max(1e-6, part[3]! - part[1]!);
  for (let column = 0; column < 4; column += 1) {
    const at = column * 4;
    const w = p[at + 3]!;
    out[at] = (2 * p[at]! - (part[0]! + part[2]!) * w) / wide;
    out[at + 1] = (2 * p[at + 1]! - (part[1]! + part[3]!) * w) / tall;
    out[at + 2] = p[at + 2]!;
    out[at + 3] = w;
  }
  return out;
}

const _viewport = /* @__PURE__ */ new Vector4();

/**
 * The size in pixels of the picture being drawn, into `out`: `into`'s, or on
 * the screen the part of the canvas this view has. For one view that is the
 * drawing buffer, which is what every caller of this used to ask for.
 *
 * `into` is what the picture is for, the renderer's target unless said: a
 * pass in the middle of drawing something small of its own still means the
 * screen. The screen's part is read from the viewport the renderer is keeping
 * for the screen, which holds whatever target is bound just now.
 */
export function pictureSize(renderer: WebGLRenderer, out: Vector2, into: { readonly width: number; readonly height: number } | null = renderer.getRenderTarget()): Vector2 {
  if (into) return out.set(into.width, into.height);
  const ratio = renderer.getPixelRatio();
  renderer.getViewport(_viewport);
  return out.set(Math.floor(_viewport.z * ratio), Math.floor(_viewport.w * ratio));
}

/** Where on the canvas the picture being drawn starts, in pixels from its bottom-left corner: nought for one view, and for a target. */
export function pictureOrigin(renderer: WebGLRenderer, out: Vector2): Vector2 {
  if (renderer.getRenderTarget()) return out.set(0, 0);
  const ratio = renderer.getPixelRatio();
  renderer.getViewport(_viewport);
  return out.set(Math.floor(_viewport.x * ratio), Math.floor(_viewport.y * ratio));
}

/** The view a picture kept for the screen belongs to: the one being drawn, or the first for a picture drawn into a target, which has only the one. */
export function pictureSlot(renderer: WebGLRenderer): number {
  return renderer.getRenderTarget() ? 0 : drawing.view;
}
