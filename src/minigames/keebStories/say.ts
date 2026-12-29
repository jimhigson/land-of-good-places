import { Vector3, type Camera } from 'three';

/**
 * What is said in one of Keeb-Kerb's stories: a bubble over the speaker's head, kept whole on the
 * screen. The park's own bubble (`ui/SpeechBubble.ts`) is drawn by the park's
 * camera, which is not here.
 */
const STYLE_ID = 'keeb-story-styles';
const STYLES = /* css */ `
.kd-say {
  position: absolute;
  left: 0;
  top: 0;
  width: max-content;
  max-width: min(18rem, calc(100% - 2rem));
  padding: 0.5rem 1.1rem;
  border-radius: 1.4rem;
  border: 0.2rem solid #ff8fbf;
  background: #fff6ea;
  color: var(--lgp-ink);
  font-size: 1.375rem;
  font-weight: 700;
  line-height: 1.25;
  text-align: center;
  pointer-events: none;
}
.kd-say[data-shown='false'] { visibility: hidden; }
.kd-leave {
  position: absolute;
  top: calc(1rem + env(safe-area-inset-top));
  right: calc(1rem + env(safe-area-inset-right));
  pointer-events: auto;
}
`;

/** Pixels kept clear at the sides and under it, and at the top where the way out is. */
const EDGE = 12;
const TOP = 84;

export interface SayBubble {
  show(text: string | null, over: Readonly<Vector3>, camera: Camera): void;
  dispose(): void;
}

function ensureStyles(): void {
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLES;
    document.head.append(style);
  }
}

/** The ✕ that ends a story early: `.shop-close`, the park's own. It goes when the overlay is cleared. */
export function addWayOut(container: HTMLElement, label: string, leave: () => void): void {
  ensureStyles();
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'shop-close kd-leave';
  button.setAttribute('aria-label', label);
  button.textContent = '✕';
  // The layer under it takes hold of every press, and a press it holds is no click of this button's.
  button.addEventListener('pointerdown', (event) => event.stopPropagation());
  button.addEventListener('click', () => {
    button.blur();
    leave();
  });
  container.append(button);
}

export function createSayBubble(container: HTMLElement): SayBubble {
  ensureStyles();
  const bubble = document.createElement('div');
  bubble.className = 'kd-say';
  bubble.dataset.shown = 'false';
  bubble.setAttribute('aria-live', 'polite');
  container.append(bubble);
  const at = new Vector3();
  let said: string | null = null;
  let width = 0;
  let height = 0;
  let within = { width: 0, height: 0 };
  const measure = (): void => {
    width = bubble.offsetWidth;
    height = bubble.offsetHeight;
    within = { width: container.clientWidth, height: container.clientHeight };
  };
  // Measured when the words or the screen change, never in a frame.
  const watch = new ResizeObserver(measure);
  watch.observe(container);
  return {
    show(text, over, camera) {
      if (text !== said) {
        said = text;
        bubble.dataset.shown = text === null ? 'false' : 'true';
        if (text !== null) {
          bubble.textContent = text;
          measure();
        }
      }
      if (text === null) return;
      at.copy(over).project(camera);
      const x = (at.x * 0.5 + 0.5) * within.width - width / 2;
      const y = (0.5 - at.y * 0.5) * within.height - height;
      const left = Math.max(EDGE, Math.min(within.width - width - EDGE, x));
      const top = Math.max(TOP, Math.min(within.height - height - EDGE, y));
      bubble.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
    },
    dispose() {
      watch.disconnect();
      bubble.remove();
    },
  };
}
