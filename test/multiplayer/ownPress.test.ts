import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import '../../scripts/headless-dom.mjs';
import type { PlayerHands } from '../../src/core/input/heldStick';
import { OwnPress } from '../../src/core/input/ownPress';
import { RideCamera } from '../../src/core/RideCamera';

/**
 * **A ride is pressed and looked round by its own child's fingers** (branch
 * `mp/s3-ferris`). Found by playing it, 2 Jan 2027, two children on one
 * phone: a tap in player two's half shut player one's end card, and player
 * two's own taps and drags did nothing at all.
 */
const half = (top: number): PlayerHands => ({ keyboard: false, gamepad: false, area: () => ({ left: 0, top, width: 390, height: 422 }) });
const listeners = new Map<string, Set<(event: unknown) => void>>();
const real = { add: window.addEventListener, remove: window.removeEventListener };
const send = (type: string, clientX: number, clientY: number, pointerType = 'touch'): void => {
  for (const listener of [...(listeners.get(type) ?? [])]) listener({ type, clientX, clientY, pointerType, pointerId: 1 });
};
const MIDDLE = () => ({ x: 0, y: 0 });

beforeEach(() => {
  listeners.clear();
  window.addEventListener = ((type: string, listener: (event: unknown) => void) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(listener)) as typeof window.addEventListener;
  window.removeEventListener = ((type: string, listener: (event: unknown) => void) => void listeners.get(type)?.delete(listener)) as typeof window.removeEventListener;
});
afterEach(() => {
  window.addEventListener = real.add;
  window.removeEventListener = real.remove;
});

describe("two children's fingers on one glass", () => {
  it('a press is the ride\'s of the child whose half it lands in, once', () => {
    // Seen red with `OwnPress` not asking `inHands`: "player one: expected { x: 100, y: 600 } to be null".
    const one = new OwnPress(half(0), true);
    const two = new OwnPress(half(422), false);
    send('pointerdown', 100, 600);
    expect(one.take(MIDDLE), 'player one').toBeNull();
    expect(two.take(MIDDLE)).toEqual({ x: 100, y: 600 });
    expect(two.take(MIDDLE), 'only once').toBeNull();
    // The mouse is player one's wherever it is, and nobody else's.
    send('pointerdown', 100, 600, 'mouse');
    expect(two.take(MIDDLE)).toBeNull();
    expect(one.take(MIDDLE)).toEqual({ x: 100, y: 600 });
    one.dispose();
    two.dispose();
    expect(listeners.get('pointerdown')!.size, 'nothing left listening').toBe(0);
  });

  it('a drag in her own half turns her own view and not the other child\'s', () => {
    // Seen red with `readSteer` not reading the drag: "her own view: expected 0 to be less than 0".
    const still = { moveX: 0, moveY: 0, peekX: 0, peekY: 0 };
    const view = (top: number): RideCamera => {
      const made = new RideCamera({ sensorLook: false });
      made.mouse = false;
      made.steeredBy = still;
      made.dragBy(half(top));
      return made;
    };
    const [one, two] = [view(0), view(422)];
    send('pointerdown', 100, 600);
    send('pointermove', 160, 600);
    for (let i = 0; i < 20; i += 1) for (const each of [one, two]) each.update(1 / 60, i / 60);
    expect(two.heading, 'her own view').toBeLessThan(0);
    expect(one.heading, "the other child's").toBe(0);
    // Where the glass is not hers, no drag is.
    two.dragBy(null);
    expect(two.update(1 / 60, 1).dragging).toBe(false);
  });
});
