import { BufferGeometry, Float32BufferAttribute, FramebufferTexture, Mesh, OrthographicCamera, Scene, ShaderMaterial, Vector2, Vector4, type WebGLRenderer } from 'three';
import type { BufferRect } from '../views/ViewLayout';

const _size = /* @__PURE__ */ new Vector2();
const _viewport = /* @__PURE__ */ new Vector4();
const _scissor = /* @__PURE__ */ new Vector4();

/**
 * **One child's part of an angled screen, kept while the other's is drawn.**
 *
 * Two players' angled split (`game/views/AngledSplit.ts`) cuts the screen
 * with a line at any angle, and the graphics card can only be told to keep
 * to a rectangle. So each picture is drawn over the box round its child's
 * part, and the two boxes overlap. Player two's is drawn first and all of
 * its box is kept here ({@link save}); player one's is then drawn over its
 * own box, whatever its passes do there (the ink line, the rainbow, the
 * mist, the sky, a clear to black); and then player two's own side of the
 * line is put back from what was kept ({@link restore}). Nothing of either
 * picture is left on the other side of the line, and no pass has to know
 * there is one.
 *
 * Made the first time an angled frame is drawn, and never with one player.
 */
export class RegionKeep {
  private kept: FramebufferTexture | null = null;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material = new ShaderMaterial({
    uniforms: {
      kept: { value: null },
      size: { value: new Vector2(1, 1) },
      // The line: a point on it and the way to the kept side, in the drawing buffer's pixels from its bottom-left corner.
      line: { value: new Vector4(0, 0, 1, 0) },
    },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: [
      'uniform sampler2D kept;',
      'uniform vec2 size;',
      'uniform vec4 line;',
      'void main() {',
      '  if (dot(gl_FragCoord.xy - line.xy, line.zw) < 0.0) discard;',
      '  gl_FragColor = vec4(texture2D(kept, gl_FragCoord.xy / size).rgb, 1.0);',
      '}',
    ].join('\n'),
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  /**
   * Nothing to see: only "as near as can be" written for every pixel on one
   * side of the line ({@link hide}), so that whatever is drawn there after it
   * is behind it and is not shaded at all.
   */
  private readonly nearest = new ShaderMaterial({
    uniforms: { line: { value: new Vector4(0, 0, 1, 0) } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, -1.0, 1.0); }',
    fragmentShader: ['uniform vec4 line;', 'void main() {', '  if (dot(gl_FragCoord.xy - line.xy, line.zw) < 0.0) discard;', '  gl_FragColor = vec4(0.0);', '}'].join('\n'),
    depthTest: false,
    depthWrite: true,
    colorWrite: false,
    toneMapped: false,
  });
  private readonly mesh: Mesh;

  constructor() {
    const geometry = new BufferGeometry();
    // One triangle over the whole screen.
    geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const mesh = new Mesh(geometry, this.material);
    mesh.frustumCulled = false;
    this.mesh = mesh;
    this.scene.add(mesh);
    this.scene.matrixAutoUpdate = false;
  }

  /**
   * **The other child's side of the line, shut to what is about to be
   * drawn**: straight after the screen is cleared for a picture, everything
   * on the side the way (`wayX`, `wayY`, the page's own axes) points to is
   * marked as near as can be. A picture is laid over the whole box round its
   * child's part, and most of what it would draw outside her part is solid
   * and lit: behind this it costs nothing. What does not ask how far things
   * are (the lines, the mist) still draws there, and {@link restore} is what
   * keeps the other picture whole.
   */
  hide(renderer: WebGLRenderer, wayX: number, wayY: number): void {
    renderer.getDrawingBufferSize(_size);
    (this.nearest.uniforms['line']!.value as Vector4).set(_size.x / 2, _size.y / 2, wayX, -wayY);
    const clears = renderer.autoClear;
    renderer.autoClear = false;
    this.mesh.material = this.nearest;
    try {
      renderer.render(this.scene, this.camera);
    } finally {
      this.mesh.material = this.material;
      renderer.autoClear = clears;
    }
  }

  /** Keeps what is on the screen in `box` (the drawing buffer's pixels). */
  save(renderer: WebGLRenderer, box: BufferRect): void {
    renderer.getDrawingBufferSize(_size);
    let { kept } = this;
    if (!kept || kept.image.width !== _size.x || kept.image.height !== _size.y) {
      kept?.dispose();
      kept = new FramebufferTexture(_size.x, _size.y);
      this.kept = kept;
      renderer.initTexture(kept);
    }
    const gl = renderer.getContext();
    const made = (renderer.properties.get(kept) as { __webglTexture?: WebGLTexture }).__webglTexture;
    if (!made) return;
    renderer.state.bindTexture(gl.TEXTURE_2D, made);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, box.x, box.y, box.x, box.y, box.width, box.height);
    renderer.state.unbindTexture();
  }

  /**
   * Puts back what was kept in `box`, on the side of the line the way
   * (`wayX`, `wayY`) points to. The line goes through the middle of the
   * screen; the way is in the page's own axes (y down).
   */
  restore(renderer: WebGLRenderer, box: BufferRect, wayX: number, wayY: number): void {
    const { kept, material } = this;
    if (!kept) return;
    renderer.getDrawingBufferSize(_size);
    material.uniforms['kept']!.value = kept;
    (material.uniforms['size']!.value as Vector2).copy(_size);
    (material.uniforms['line']!.value as Vector4).set(_size.x / 2, _size.y / 2, wayX, -wayY);
    const ratio = renderer.getPixelRatio();
    const within = renderer.getScissorTest();
    const clears = renderer.autoClear;
    renderer.getViewport(_viewport);
    renderer.getScissor(_scissor);
    renderer.autoClear = false;
    renderer.setViewport(0, 0, _size.x / ratio, _size.y / ratio);
    renderer.setScissor((box.x + 0.25) / ratio, (box.y + 0.25) / ratio, (box.width + 0.25) / ratio, (box.height + 0.25) / ratio);
    renderer.setScissorTest(true);
    try {
      renderer.render(this.scene, this.camera);
    } finally {
      renderer.autoClear = clears;
      renderer.setViewport(_viewport);
      renderer.setScissor(_scissor);
      renderer.setScissorTest(within);
    }
  }

  dispose(): void {
    this.kept?.dispose();
    this.kept = null;
    this.material.dispose();
    this.nearest.dispose();
  }
}
