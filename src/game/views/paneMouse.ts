/** The presses a button in a pane answers, in the order a browser sends them. */
const PRESSES = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'contextmenu'] as const;

/**
 * **The mouse presses nothing in the half of a child it is not held by.**
 * The mouse is always player one's (Jim, 1 Jan 2027), and over the other
 * child's half its pointer already says "no action" (`pointer/HoverIntent`):
 * but whatever that child had opened in her own pane (her curtain game's
 * cross and its hold, her stall's cross, her shop's list, her face paint
 * picker) still took a click, so player one's mouse ended player two's game.
 *
 * Every press of a mouse on anything inside `pane` is stopped before it gets
 * there. A finger is not a mouse: a shared touch screen is untouched. Nor is
 * her own key's press of a button (a click with no pointer and no count).
 * `pane` is her pane, or anything else that is hers and on the page: her chips.
 * Answers what puts it back.
 */
export function keepMouseOut(pane: HTMLElement): () => void {
  // Safari's `click` has no `pointerType`: it is the mouse's if the press before it was.
  let byMouse = false;
  const stop = (event: Event): void => {
    const type = (event as Partial<PointerEvent>).pointerType;
    if (event.type === 'pointerdown') byMouse = type === 'mouse';
    // A click her own use key made (`Screens.press` clicks the lit button) says no pointer either, and counts no
    // clicks: it is hers, whatever the mouse pressed in her half before it. The mouse's own counts at least one.
    const unsaid = type === undefined || type === '';
    const mouse = type === 'mouse' || (unsaid && byMouse && (event.type === 'contextmenu' || ((event as Partial<MouseEvent>).detail ?? 0) > 0));
    if (!mouse) return;
    event.stopPropagation();
    event.preventDefault();
  };
  for (const press of PRESSES) pane.addEventListener(press, stop, true);
  return () => {
    for (const press of PRESSES) pane.removeEventListener(press, stop, true);
  };
}
