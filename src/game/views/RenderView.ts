import { Vector2, type PerspectiveCamera, type WebGLRenderer } from 'three';
import type { IsoCamera } from '../../core/IsoCamera';
import { zoomForScale } from './togetherRule';
import { bufferRect, type BufferRect, type ViewRect } from './ViewLayout';

const _size = /* @__PURE__ */ new Vector2();

/**
 * **One picture of the park on the canvas**: where it goes, and the camera it
 * is drawn through. One player has one, the whole canvas. Two have one each,
 * side by side, and the frame draws them in turn (`game/render/ParkRender.ts`).
 *
 * Every picture is drawn with the renderer's viewport and scissor on its own
 * rectangle, so each shader works in 0..1 of its own picture and a clear
 * never reaches the picture beside it. What is a view's own is found by
 * {@link index}, by whichever pass keeps it (`core/pictureView.ts`): the ink
 * line's hidden picture and the rainbow's, the mist's and the sun rays' small
 * ones. What is chosen for one camera and written into the one scene — the
 * sky's lie, the haze, the sun's shadow box, which children and which items
 * are drawn and how finely — is chosen again for each, just before it is
 * drawn.
 */
export class RenderView {
  /** Which of the screen's pictures this is: 0 is player one's. */
  readonly index: number;
  /** The follow camera of whoever this picture is for. */
  readonly follow: IsoCamera;
  /** Where it goes on the canvas: page pixels from the top-left corner. */
  rect: ViewRect = { x: 0, y: 0, width: 1, height: 1 };
  /** {@link rect} in the drawing buffer's pixels, as of the last {@link aim}. */
  readonly buffer: BufferRect = { x: 0, y: 0, width: 1, height: 1 };
  /**
   * The only part of {@link rect} that is drawn on, or null for all of it:
   * the box round this child's part of an angled screen (`AngledSplit.ts`),
   * whose picture is laid over the whole screen. Page pixels, as `rect` is.
   */
  clip: ViewRect | null = null;
  /** {@link clip} in the drawing buffer's pixels, as of the last {@link aim}; {@link buffer} with none. */
  readonly clipBuffer: BufferRect = { x: 0, y: 0, width: 1, height: 1 };
  /** How many times what its shape alone would show the follow camera shows (`IsoCamera.resize`). */
  frameTimes = 1;
  private readonly own: () => PerspectiveCamera | null;

  /** `own`: whatever has this picture instead of the follow camera, a ride's camera or a photo's, or null. */
  constructor(index: number, follow: IsoCamera, own: () => PerspectiveCamera | null) {
    this.index = index;
    this.follow = follow;
    this.own = own;
  }

  /** What it is drawn through. */
  get camera(): PerspectiveCamera {
    return this.own() ?? this.follow.camera;
  }

  /** Whatever has the picture instead of the follow camera, or null. */
  get ownCamera(): PerspectiveCamera | null {
    return this.own();
  }

  /** Puts it at `rect`, and fits its follow camera to that shape. */
  place(rect: ViewRect, frameTimes = 1): void {
    this.rect = rect;
    this.frameTimes = frameTimes;
    this.follow.resize(rect.width, rect.height, frameTimes);
  }

  /** The zoom at which this picture's follow camera shows `scale` metres to the pixel. */
  zoomFor(scale: number): number {
    return zoomForScale(scale, this.rect.width, this.rect.height) * this.frameTimes;
  }

  /**
   * Points the renderer at this picture's part of a canvas `width` by
   * `height` page pixels: viewport and scissor both, the scissor on.
   *
   * The renderer takes page pixels, multiplies each number by the pixel
   * ratio and then rounds it (now) or floors it (whenever a render target is
   * unbound again), each by itself. So every number is handed over a quarter
   * of a buffer pixel high: both land on the pixel meant, at any ratio, and
   * two views meet exactly (`ViewLayout.bufferRect`).
   */
  aim(renderer: WebGLRenderer, width: number, height: number): void {
    renderer.getDrawingBufferSize(_size);
    const { x, y, width: w, height: h } = bufferRect(this.rect, width, height, _size.x, _size.y, this.buffer);
    const ratio = renderer.getPixelRatio();
    const px = (x + 0.25) / ratio;
    const py = (y + 0.25) / ratio;
    const pw = (w + 0.25) / ratio;
    const ph = (h + 0.25) / ratio;
    renderer.setViewport(px, py, pw, ph);
    const { clip, clipBuffer } = this;
    if (clip) {
      const part = bufferRect(clip, width, height, _size.x, _size.y, clipBuffer);
      renderer.setScissor((part.x + 0.25) / ratio, (part.y + 0.25) / ratio, (part.width + 0.25) / ratio, (part.height + 0.25) / ratio);
    } else {
      clipBuffer.x = x;
      clipBuffer.y = y;
      clipBuffer.width = w;
      clipBuffer.height = h;
      renderer.setScissor(px, py, pw, ph);
    }
    renderer.setScissorTest(true);
  }
}
