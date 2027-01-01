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
 * there. A finger is not a mouse: a shared touch screen is untouched.
 * Answers what puts it back.
 */
export function keepMouseOut(pane: HTMLElement): () => void {
  // Safari's `click` has no `pointerType`: it is the mouse's if the press before it was.
  let byMouse = false;
  const stop = (event: Event): void => {
    const type = (event as Partial<PointerEvent>).pointerType;
    if (event.type === 'pointerdown') byMouse = type === 'mouse';
    const mouse = type === 'mouse' || ((type === undefined || type === '') && byMouse);
    if (!mouse) return;
    event.stopPropagation();
    event.preventDefault();
  };
  for (const press of PRESSES) pane.addEventListener(press, stop, true);
  return () => {
    for (const press of PRESSES) pane.removeEventListener(press, stop, true);
  };
}
