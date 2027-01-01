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
};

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
