import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputSystem } from '../../src/core/input/InputSystem';
import { machine, PAD, press } from './machine';

/**
 * **The screens before the park hear every controller** (mp/s3-pause, 2 Jan
 * 2027). Before anybody has been given one, `'first'` was the one that woke
 * last: the other child's did nothing on the start screen, the slot picker
 * or the creator. `'any'` is all of them as one.
 */
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("every controller at once ('any')", () => {
  it('a button on either pad is pressed, and the stick pushed furthest is the one heard', () => {
    const m = machine();
    const all = new InputSystem({ devices: m.devices, keyboard: false, mouse: false, gamepad: 'any' });
    const newest = new InputSystem({ devices: m.devices, keyboard: false, mouse: false, gamepad: 'first' });
    newest.attach(m.window);
    const pad0 = m.plug(0);
    const pad1 = m.plug(1);

    // The older controller: nothing to `'first'`, which is why this exists.
    press(pad0, PAD.A);
    all.update();
    newest.update();
    expect(newest.justPressed('jump'), "the control: 'first' is the newest pad only").toBe(false);
    expect(all.justPressed('jump')).toBe(true);
    expect(all.gamepadConnected).toBe(true);

    pad0.buttons[PAD.A] = { pressed: false, value: 0 };
    pad0.axes[0] = 0.5;
    pad1.axes[1] = -1;
    press(pad1, PAD.B);
    all.update();
    expect(all.justPressed('cancel')).toBe(true);
    expect([all.moveX, all.moveY]).toEqual([0, 1]);

    pad1.axes[1] = 0;
    all.update();
    expect(all.moveX).toBeGreaterThan(0);
    expect(all.moveY + 0).toBe(0);
  });

  it('with no controller there is none, and nothing is held', () => {
    const m = machine();
    const all = new InputSystem({ devices: m.devices, keyboard: false, mouse: false, gamepad: 'any' });
    all.update();
    expect([all.gamepadConnected, all.gamepadFrame, all.moveAmount]).toEqual([false, null, 0]);
  });
});
