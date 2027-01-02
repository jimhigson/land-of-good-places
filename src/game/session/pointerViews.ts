import type { PointerControlsOptions, PointerView, ScreenPoint } from '../../core/input';
import type { GameViews } from '../views/GameViews';

/**
 * Whether a point lies outside its owner's own view: the mouse, which is
 * player one's wherever it is, over another child's half of the screen.
 */
export function outsideOwnView(point: ScreenPoint): boolean {
  return Math.abs(point.ndcX) > 1 || Math.abs(point.ndcY) > 1;
}

/**
 * **Whose part of a shared screen a finger or the mouse is in**: the drawing's
 * own rectangles (`GameViews.layout`), in the page's pixels, for
 * `PointerControls`' `viewAt` and `viewOf`. A view's number is its player's.
 *
 * Where the canvas is on the page is measured when it changes size
 * ({@link measure}) and never while a pointer is being answered.
 */
export class PointerViews {
  private readonly canvas: HTMLCanvasElement;
  private readonly views: () => GameViews;
  /** Whether a finger in player `owner`'s picture is hers (`deviceSplit.ts`'s `fingersAreHers`). */
  private readonly touches: (owner: number) => boolean;
  private left = 0;
  private top = 0;
  /** One answer a player, written over at each call: what is asked copies it at once. */
  private readonly answers: { owner: number; left: number; top: number; width: number; height: number }[] = [];

  constructor(canvas: HTMLCanvasElement, views: () => GameViews, touches: (owner: number) => boolean = () => true) {
    this.canvas = canvas;
    this.views = views;
    this.touches = touches;
  }

  /** What `PointerControls` is given of this: whose view a place is in, whose a finger there is, and where a player's view is. */
  get options(): Pick<PointerControlsOptions, 'viewAt' | 'viewOf' | 'fingerAt'> {
    return { viewAt: this.viewAt, viewOf: this.viewOf, fingerAt: this.fingerAt };
  }

  /** Where the canvas is on the page: at the start, and whenever it changes size. */
  measure(): void {
    const box = this.canvas.getBoundingClientRect();
    this.left = box.left;
    this.top = box.top;
  }

  /** Whose view the place is in, or null for nobody's. */
  readonly viewAt = (clientX: number, clientY: number): PointerView | null => {
    const views = this.views();
    const x = clientX - this.left;
    const y = clientY - this.top;
    // An angled screen: by which side of the line it is on. Each picture is laid over the whole screen there.
    const owner = views.angledOwner(x, y);
    if (owner >= 0) return x >= 0 && y >= 0 && x < views.at(owner).rect.width && y < views.at(owner).rect.height ? this.answer(owner) : null;
    for (let i = 0; i < views.count; i += 1) {
      const { rect } = views.at(i);
      if (x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height) return this.answer(i);
    }
    return null;
  };

  /**
   * Whose a finger that comes down at the place is: the child's whose picture
   * it is in, if any of the glass is hers. Over the half of a child who plays
   * with something else it is nobody's, as the mouse there does nothing.
   */
  readonly fingerAt = (clientX: number, clientY: number): PointerView | null => {
    const view = this.viewAt(clientX, clientY);
    return view !== null && this.touches(view.owner) ? view : null;
  };

  /** Player `owner`'s view, wherever the pointer is. While one picture has the whole screen, that one is player one's. */
  readonly viewOf = (owner: number, clientX?: number, clientY?: number): PointerView | null => {
    const views = this.views();
    if (owner >= views.count) return null;
    // On an angled screen her picture is laid over the whole screen, the other child's part too. A place across the
    // line is measured well outside her view, as a place in the other half of a straight screen is.
    if (clientX !== undefined && clientY !== undefined) {
      const under = views.angledOwner(clientX - this.left, clientY - this.top);
      if (under >= 0 && under !== owner) {
        const { rect } = views.at(owner);
        const away = this.away;
        away.owner = owner;
        away.left = this.left + rect.x + 4 * rect.width;
        away.top = this.top + rect.y;
        away.width = rect.width;
        away.height = rect.height;
        return away;
      }
    }
    return this.answer(owner);
  };
  private readonly away = { owner: 0, left: 0, top: 0, width: 1, height: 1 };

  private answer(owner: number): PointerView {
    const { rect } = this.views().at(owner);
    const answer = (this.answers[owner] ??= { owner, left: 0, top: 0, width: 1, height: 1 });
    answer.left = this.left + rect.x;
    answer.top = this.top + rect.y;
    answer.width = rect.width;
    answer.height = rect.height;
    return answer;
  }
}
