import { perfRequested } from '../core/perfTools';

/**
 * **F9: how many frames a second, in the bottom left corner; F9 again and it is gone.**
 *
 * For a grown-up at a keyboard, so nothing in the game mentions it. It counts
 * frames for itself, so it works on every screen and changes nothing it is
 * measuring; off, it costs nothing at all. `?perf=1` already shows the figure
 * there, with much more (`PerfOverlay.ts`), so F9 does nothing on such a link.
 */

const KEY = 'F9';
/** How often the figure is rewritten. Counted by the clock, so a stall shows as a low figure. */
const REFRESH_MS = 500;

/** Listens for F9 from now on. Called once, at boot. */
export function listenForFpsKey(): void {
  if (perfRequested()) return;
  let turnOff: (() => void) | null = null;
  // Capture, so no menu or mini-game that keeps the keys to itself can hide it.
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.code !== KEY) return;
      event.preventDefault();
      if (event.repeat) return;
      if (turnOff) {
        turnOff();
        turnOff = null;
      } else {
        turnOff = showFps();
      }
    },
    { capture: true },
  );
}

function showFps(): () => void {
  const box = document.createElement('div');
  box.className = 'fps-counter';
  box.setAttribute('aria-hidden', 'true');
  Object.assign(box.style, {
    position: 'fixed',
    left: 'calc(0.5rem + env(safe-area-inset-left))',
    bottom: 'calc(0.5rem + env(safe-area-inset-bottom))',
    padding: '0.3rem 0.6rem',
    background: 'rgba(0, 0, 0, 0.7)',
    color: '#fff',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    fontSize: '1.5rem',
    fontWeight: '700',
    borderRadius: '0.5rem',
    pointerEvents: 'none',
    userSelect: 'none',
    zIndex: '99998',
  } satisfies Partial<CSSStyleDeclaration>);
  const figure = document.createTextNode('– fps');
  box.append(figure);
  document.body.append(box);

  let frames = 0;
  let since = performance.now();
  let handle = requestAnimationFrame(function count() {
    handle = requestAnimationFrame(count);
    frames += 1;
    const now = performance.now();
    if (now - since < REFRESH_MS) return;
    figure.data = `${Math.round((frames * 1000) / (now - since))} fps`;
    frames = 0;
    since = now;
  });
  return () => {
    cancelAnimationFrame(handle);
    box.remove();
  };
}
