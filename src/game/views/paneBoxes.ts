import type { ViewLayout, ViewRect } from './ViewLayout';

/** One player's part of the screen, for what is laid over her picture: where it is, and which of the screen's own edges it reaches. */
export interface PaneBox {
  readonly rect: ViewRect;
  /** The screen's edges this part touches: a notch or a home bar is kept clear of only on those. */
  readonly top: boolean;
  readonly right: boolean;
  readonly bottom: boolean;
  readonly left: boolean;
}

/**
 * **Each picture's rectangle as a pane laid over it** (`PlayerPanes.ts`): the
 * layout's own rectangles, and which edges of the whole screen each reaches.
 * One whole pane for one picture; two that tile the screen for two.
 *
 * Pure, and asked only when the layout changes: it makes new objects.
 */
export function paneBoxes(layout: ViewLayout): PaneBox[] {
  const { views } = layout;
  // Panes that do not cover the screen between them (an angled split's): its edges are the screen's own.
  let right = layout.screen ? layout.screen.x + layout.screen.width : 0;
  let bottom = layout.screen ? layout.screen.y + layout.screen.height : 0;
  for (const rect of views) {
    right = Math.max(right, rect.x + rect.width);
    bottom = Math.max(bottom, rect.y + rect.height);
  }
  // A map beside a picture is part of the screen too: the picture does not reach that edge.
  for (const rect of layout.maps) {
    if (!rect) continue;
    right = Math.max(right, rect.x + rect.width);
    bottom = Math.max(bottom, rect.y + rect.height);
  }
  return views.map((rect) => ({
    rect,
    top: rect.y <= 0,
    left: rect.x <= 0,
    right: rect.x + rect.width >= right,
    bottom: rect.y + rect.height >= bottom,
  }));
}
