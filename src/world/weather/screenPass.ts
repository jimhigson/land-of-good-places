import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  OrthographicCamera,
  Scene,
  Vector2,
  type ShaderMaterial,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { pictureSize } from '../../core/pictureView';

/** One triangle over the whole of the picture: what everything drawn by {@link ScreenPass} has for its vertex shader. */
export const SCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const _size = /* @__PURE__ */ new Vector2();

/**
 * **Draws a shader over the whole of a small picture**, kept out of the scene:
 * how the mist and the sun's rays (`mist.ts`) and the dust going past the space
 * wheel's cars (`ferrisWheel/dust.ts`) are each worked out at a part of the
 * screen's size before the screen is touched.
 */
export class ScreenPass {
  /** The triangle, for whatever is laid over the finished picture as well. */
  readonly screen = new BufferGeometry();
  private readonly bench = new Scene();
  private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: Mesh<BufferGeometry, ShaderMaterial>;

  constructor(material: ShaderMaterial) {
    this.screen.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new Mesh(this.screen, material);
    this.quad.frustumCulled = false;
    this.bench.add(this.quad);
  }

  /**
   * Sizes `picture` to one part in `share` each way of what is being drawn
   * `into`: a target, or on the screen the view being drawn, which is the
   * whole canvas unless it holds more than one (`core/pictureView.ts`).
   */
  fit(renderer: WebGLRenderer, into: WebGLRenderTarget | null, picture: WebGLRenderTarget, share: number): void {
    pictureSize(renderer, _size, into);
    const w = Math.ceil(_size.x / share);
    const h = Math.ceil(_size.y / share);
    if (picture.width !== w || picture.height !== h) picture.setSize(w, h);
  }

  /** The caller puts the renderer's own target back. */
  draw(renderer: WebGLRenderer, material: ShaderMaterial, target: WebGLRenderTarget): void {
    this.quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(this.bench, this.flat);
  }

  dispose(): void {
    this.screen.dispose();
  }
}
