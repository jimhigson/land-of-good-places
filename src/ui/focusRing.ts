/** The rainbow round whichever half of the split screen has the controls. All of it is `.focus-ring` in `style.css`. */
export function focusRing(): HTMLElement {
  const ring = document.createElement('div');
  ring.className = 'focus-ring';
  for (let side = 0; side < 4; side += 1) ring.append(document.createElement('span'));
  return ring;
}
