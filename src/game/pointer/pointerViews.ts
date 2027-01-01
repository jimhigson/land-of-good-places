import type { PointerControlsOptions, PointerView } from '../../core/input/PointerControls';
import type { ViewLayout } from '../views/ViewLayout';

/**
 * **Whose picture a place on the screen is in**, for `PointerControls`: the
 * rectangles `ViewLayout` gave the drawing, moved to where the canvas is on
 * the page. So a pointer and the picture it is over agree by construction.
 *
 * The canvas is measured when first asked and again when the window changes
 * size, never on a move of the mouse.
 */
export function pointerViews(canvas: HTMLCanvasElement, layout: () => ViewLayout): Required<Pick<PointerControlsOptions, 'viewAt' | 'viewOf'>> {
  let measured = false;
  let left = 0;
  let top = 0;
  window.addEventListener('resize', () => {
    measured = false;
  });
  const view = { owner: 0, left: 0, top: 0, width: 0, height: 0 };
  const viewOf = (owner: number): PointerView | null => {
    const rect = layout().views[owner];
    if (!rect) return null;
    if (!measured) {
      const box = canvas.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return null;
      left = box.left;
      top = box.top;
      measured = true;
    }
    view.owner = owner;
    view.left = left + rect.x;
    view.top = top + rect.y;
    view.width = rect.width;
    view.height = rect.height;
    return view;
  };
  return {
    viewOf,
    viewAt: (clientX, clientY) => {
      const { views } = layout();
      for (let owner = 0; owner < views.length; owner += 1) {
        const at = viewOf(owner);
        if (at && clientX >= at.left && clientX < at.left + at.width && clientY >= at.top && clientY < at.top + at.height) return at;
      }
      return null;
    },
  };
}
