import { describe, expect, it } from 'vitest';
import { keepMouseOut, sayMouseOut } from '../../src/ui/mouseIsHers';

/**
 * **The mouse is player one's**: a panel in another child's half
 * (`FeedingHud`, `ShowHud`, `ClawHud` once moved into her pane) hears nothing
 * the mouse does, and everything a finger or a key does.
 *
 * Found by playing (1 Jan 2027): player one's click in player two's half
 * threw her fish, turned her show's card, dragged her claw and pressed her
 * way out. Seen red with `keepMouseOut` stopping nothing: "expected false to
 * be true" on every mouse case.
 *
 * A stand-in for the panel's root: what is listened for in the capture
 * phase, which is where a real page asks first.
 */
function panel(): { root: HTMLElement; send(type: string, pointerType?: string, detail?: number): boolean; listening(): number } {
  const capture = new Map<string, Set<(event: Event) => void>>();
  const root = {
    dataset: {} as Record<string, string>,
    addEventListener(type: string, handler: (event: Event) => void, useCapture?: boolean) {
      if (useCapture !== true) throw new Error('it must hear the press before the panel does');
      if (!capture.has(type)) capture.set(type, new Set());
      capture.get(type)!.add(handler);
    },
    removeEventListener(type: string, handler: (event: Event) => void) {
      capture.get(type)?.delete(handler);
    },
  } as unknown as HTMLElement;
  return {
    root,
    /** Whether the panel's own listeners were kept from hearing it. */
    send(type, pointerType, detail = 1) {
      let stopped = false;
      const event = { type, detail, stopPropagation: () => (stopped = true), preventDefault: () => {}, ...(pointerType === undefined ? {} : { pointerType }) } as unknown as Event;
      for (const handler of capture.get(type) ?? []) handler(event);
      return stopped;
    },
    listening: () => [...capture.values()].reduce((sum, set) => sum + set.size, 0),
  };
}

describe('a panel in another child\'s half and the mouse', () => {
  it('hears nothing the mouse does: no press, no move, no drag, no click', () => {
    const { root, send } = panel();
    keepMouseOut(root, () => true);
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'click']) expect(send(type, 'mouse'), type).toBe(true);
  });

  it('hears a finger on the glass in her half, and a pen', () => {
    const { root, send } = panel();
    keepMouseOut(root, () => true);
    for (const kind of ['touch', 'pen']) for (const type of ['pointerdown', 'pointermove', 'pointerup', 'click']) expect(send(type, kind), `${kind} ${type}`).toBe(false);
  });

  it('hears a click made by her own key or button (no pointer, no count of clicks)', () => {
    const { root, send } = panel();
    keepMouseOut(root, () => true);
    expect(send('click', '', 0)).toBe(false);
    expect(send('click', undefined, 0)).toBe(false);
  });

  it('where a click does not say what made it, goes by the press before it', () => {
    const { root, send } = panel();
    keepMouseOut(root, () => true);
    send('pointerdown', 'mouse');
    expect(send('click', undefined, 1), 'after the mouse\'s press').toBe(true);
    send('pointerdown', 'touch');
    expect(send('click', undefined, 1), 'after a finger\'s').toBe(false);
  });

  it('is player one\'s own panel again the moment it is hers: the mouse works it', () => {
    const { root, send } = panel();
    let out = true;
    keepMouseOut(root, () => out);
    expect(send('click', 'mouse'), 'control: kept out while it is another child\'s').toBe(true);
    out = false;
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'click']) expect(send(type, 'mouse'), type).toBe(false);
  });

  it('stops listening when undone, and says on the panel which it is', () => {
    const { root, listening } = panel();
    const undo = keepMouseOut(root, () => true);
    expect(listening()).toBeGreaterThan(0);
    undo();
    expect(listening()).toBe(0);
    sayMouseOut(root, true);
    expect(root.dataset.mouse).toBe('out');
    sayMouseOut(root, false);
    expect(root.dataset.mouse).toBe('in');
  });
});
