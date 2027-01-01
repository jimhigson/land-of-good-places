import { Color, type WebGLRenderer } from 'three';

/** All of the screen black, whatever part of it is being drawn on. */
export function clearBlack(renderer: WebGLRenderer): void {
  const within = renderer.getScissorTest();
  const colour = renderer.getClearColor(new Color());
  const alpha = renderer.getClearAlpha();
  renderer.setScissorTest(false);
  renderer.setClearColor(0x000000, 1);
  renderer.clear(true, false, false);
  renderer.setClearColor(colour, alpha);
  renderer.setScissorTest(within);
}
