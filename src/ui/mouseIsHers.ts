/** Everything a pointer does to what is under it. */
const POINTER_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click', 'dblclick', 'contextmenu'] as const;

/**
 * **The mouse is player one's, always** (Jim, 1 Jan 2027: *"Mouse is always
 * player one"*). A panel put in another child's half (her feeding time, her
 * star show's card, her claw) is hers to work with her own controls, so the
 * mouse does nothing to it: no press of its buttons, no throw, no drag. A
 * finger on the glass in her half is still hers.
 *
 * `root`: the panel. `out`: whether it is another child's just now. While it
 * is, everything the mouse does to `root` or anything in it is stopped before
 * the panel's own listeners hear it, and `root` says `data-mouse='out'` so
 * its CSS can draw the "no action" pointer over it. Returns the undoing.
 */
export function keepMouseOut(root: HTMLElement, out: () => boolean): () => void {
  // A browser whose `click` does not say what made it: the press before it does.
  let pressedByMouse = false;
  const stop = (event: Event): void => {
    const kind = (event as Partial<PointerEvent>).pointerType;
    if (event.type === 'pointerdown') pressedByMouse = kind === 'mouse';
    if (!out()) return;
    // A key's click (Enter on a button) has no pointer and no count of clicks: it is not the mouse's.
    const mouse = kind === 'mouse' || (kind === undefined && pressedByMouse && (event as MouseEvent).detail > 0);
    if (!mouse) return;
    event.stopPropagation();
    event.preventDefault();
  };
  for (const name of POINTER_EVENTS) root.addEventListener(name, stop, true);
  return () => {
    for (const name of POINTER_EVENTS) root.removeEventListener(name, stop, true);
  };
}

/** Says on `root` whether the mouse is kept out of it (`data-mouse`), written only on a change. */
export function sayMouseOut(root: HTMLElement, out: boolean): void {
  const value = out ? 'out' : 'in';
  if (root.dataset.mouse !== value) root.dataset.mouse = value;
}
