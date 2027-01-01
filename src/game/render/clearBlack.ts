import { Color, Vector4, type WebGLRenderer } from 'three';

const _colour = /* @__PURE__ */ new Color();
const _viewport = /* @__PURE__ */ new Vector4();
const _scissor = /* @__PURE__ */ new Vector4();

/**
 * **All of this picture's part of the screen black**, whatever part of that
 * is being drawn on: the bands beside a selfie's picture, and the dark behind
 * shut doors.
 *
 * Its part is the renderer's viewport: the whole canvas for one view, and for
 * one view among others (`game/views/`) only its own rectangle, so one
 * player's black never wipes the other's picture. It used to turn the scissor
 * off and clear the canvas, which was the same thing while there was one.
 */
export function clearBlack(renderer: WebGLRenderer): void {
  const within = renderer.getScissorTest();
  renderer.getScissor(_scissor);
  renderer.getViewport(_viewport);
  renderer.getClearColor(_colour);
  const alpha = renderer.getClearAlpha();
  renderer.setScissor(_viewport);
  renderer.setScissorTest(true);
  renderer.setClearColor(0x000000, 1);
  renderer.clear(true, false, false);
  renderer.setClearColor(_colour, alpha);
  renderer.setScissor(_scissor);
  renderer.setScissorTest(within);
}
