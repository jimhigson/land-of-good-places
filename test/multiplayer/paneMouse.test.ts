import { describe, expect, it } from 'vitest';
import { keepMouseOut } from '../../src/game/views/paneMouse';

/**
 * **The mouse presses nothing in the other child's half**
 * (`game/views/paneMouse.ts`): player one's click on player two's cross
 * ended player two's curtain game, and closed her stall.
 *
 * **Seen red** (1 Jan 2027) by letting every press through: "a mouse press
 * on her cross is stopped before it gets there: expected false to be true".
 */

type Listener = (event: Event) => void;

/** A pane that keeps what listens to it, and whether it asked to hear a press before what is inside it does. */
function pane() {
  const listeners = new Map<string, { listener: Listener; capture: boolean }>();
  const element = {
    addEventListener: (type: string, listener: Listener, capture?: boolean) => void listeners.set(type, { listener, capture: capture === true }),
    removeEventListener: (type: string) => void listeners.delete(type),
  } as unknown as HTMLElement;
  /** Whether a press of `type` by `pointerType` is stopped on its way in. */
  /** Whether a press of `type` by `pointerType` is stopped on its way in. `detail`: how many clicks it counts, none for a key's. */
  const stopped = (type: string, pointerType?: string, detail = 1): boolean => {
    let stop = false;
    const heard = listeners.get(type);
    if (!heard?.capture) return false;
    heard.listener({ type, pointerType, detail, stopPropagation: () => (stop = true), preventDefault: () => undefined } as unknown as Event);
    return stop;
  };
  return { element, stopped, listeners };
}

describe('a pane whose child does not hold the mouse', () => {
  it('takes no press of the mouse, and every press of a finger', () => {
    const { element, stopped, listeners } = pane();
    const back = keepMouseOut(element);
    expect(stopped('pointerdown', 'mouse'), 'a mouse press on her cross is stopped before it gets there').toBe(true);
    expect(stopped('pointerup', 'mouse')).toBe(true);
    expect(stopped('click', 'mouse')).toBe(true);
    // A browser whose click does not say what made it: the mouse's, after a mouse's press.
    expect(stopped('click')).toBe(true);

    expect(stopped('pointerdown', 'touch'), 'a finger is hers').toBe(false);
    expect(stopped('click', 'touch')).toBe(false);
    expect(stopped('click'), 'and so is the click after it').toBe(false);

    back();
    expect(listeners.size, 'put back as it was').toBe(0);
  });

  /**
   * Player two's E in her face paint picker chose nothing once player one's
   * mouse had clicked in it: her key presses the lit button by clicking it
   * (`Screens.press`), a click that says no pointer, and after a mouse's
   * press in her half every such click was taken for the mouse's.
   *
   * **Seen red** (2 Jan 2027) without the count of clicks: "her own key's
   * click is hers, after a mouse's press: expected true to be false".
   */
  it('takes the click her own key makes, whatever the mouse pressed before it', () => {
    const { element, stopped } = pane();
    keepMouseOut(element);
    expect(stopped('pointerdown', 'mouse')).toBe(true);
    expect(stopped('click', 'mouse')).toBe(true);
    // `element.click()`: no pointer (Chrome says '', Safari nothing at all) and no clicks counted.
    expect(stopped('click', '', 0), "her own key's click is hers, after a mouse's press").toBe(false);
    expect(stopped('click', undefined, 0)).toBe(false);
    // The mouse's own next click, in a browser that does not say what made it, is still stopped.
    expect(stopped('pointerdown', 'mouse')).toBe(true);
    expect(stopped('click', undefined, 1)).toBe(true);
  });
});
