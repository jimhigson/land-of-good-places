import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputSystem } from '../../src/core/input/InputSystem';
import { machine, PAD, press } from './machine';

/**
 * **A controller is a player's by its index, when she is given one** (two
 * players, 1 January 2027). Before, there was one latch: the last controller
 * plugged in was "the" controller, so a second one took the first child's
 * game away. `'first'` still means exactly that, for one player.
 */
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const onPad = (devices: ReturnType<typeof machine>['devices'], gamepad: number | 'first'): InputSystem =>
  new InputSystem({ devices, keyboard: false, mouse: false, gamepad });

describe('controllers given out by index', () => {
  it('each player reads her own pad and never the other', () => {
    const m = machine();
    const zero = onPad(m.devices, 0);
    const one = onPad(m.devices, 1);
    const pad0 = m.plug(0);
    const pad1 = m.plug(1);
    const frame = (): void => {
      zero.update();
      one.update();
    };

    pad0.axes[0] = 1;
    press(pad0, PAD.A);
    pad1.axes[1] = -1;
    press(pad1, PAD.B);
    press(pad1, PAD.RT);
    frame();
    expect([zero.moveX, zero.moveY + 0, one.moveX, one.moveY]).toEqual([1, 0, 0, 1]);
    expect([zero.justPressed('jump'), zero.justPressed('cancel'), one.justPressed('jump'), one.justPressed('cancel')]).toEqual([true, false, false, true]);
    expect([...zero.gamepadFrame!.held]).toEqual(['jump']);
    expect([...one.gamepadFrame!.held].sort()).toEqual(['cancel', 'zoomIn']);
    expect(zero.zoomStep(1 / 60)).toBe(0);
    expect(one.zoomStep(1 / 60)).toBeGreaterThan(0);
    expect(m.takePadReads()).toBe(1);
  });

  it('a controller plugged in later is not taken from, or given to, a player with an index', () => {
    const m = machine();
    const one = onPad(m.devices, 1);
    one.attach(m.window);
    one.update();
    expect([one.gamepadConnected, one.gamepadFrame, one.lastDevice]).toEqual([false, null, 'gamepad']);

    // Somebody else's turns up and is pushed: nothing of hers.
    const other = m.plug(0);
    other.axes[0] = 1;
    press(other, PAD.A);
    one.update();
    expect([one.gamepadConnected, one.gamepadFrame, one.moveAmount, one.isDown('jump')]).toEqual([false, null, 0, false]);

    const hers = m.plug(1);
    hers.axes[0] = -1;
    one.update();
    expect([one.gamepadConnected, one.moveX]).toEqual([true, -1]);

    // A third is plugged in, which for one player would have taken over.
    const third = m.plug(2);
    third.axes[0] = 1;
    one.update();
    expect(one.moveX).toBe(-1);

    // Hers goes: she has none, not the next one along.
    m.unplug(1);
    one.update();
    expect([one.gamepadConnected, one.gamepadFrame, one.moveAmount]).toEqual([false, null, 0]);
  });

  it("'first' is still the last one plugged in, as one player has always had", () => {
    const m = machine();
    const solo = onPad(m.devices, 'first');
    solo.attach(m.window);
    const pad0 = m.plug(0, false);
    pad0.axes[0] = 1;
    solo.update();
    expect([solo.gamepadConnected, solo.moveX]).toEqual([true, 1]);
    const pad1 = m.plug(1);
    pad1.axes[0] = -1;
    solo.update();
    expect(solo.moveX).toBe(-1);
    m.unplug(1);
    solo.update();
    expect(solo.moveX).toBe(1);
  });

  it('tells a screen that gives controls out which pads there are, and which was just pressed', () => {
    const m = machine();
    // Nobody has been given a controller yet: the keyboard's player is the only reader.
    const keys = new InputSystem({ devices: m.devices, mouse: false, gamepad: false });
    const hub = m.devices.gamepads;
    keys.update();
    expect([...hub.connected]).toEqual([]);

    const pad0 = m.plug(0, false);
    const pad2 = m.plug(2, false);
    keys.update();
    expect([...hub.connected]).toEqual([0, 2]);
    expect([0, 1, 2].map((index) => hub.justPressed(index))).toEqual([false, false, false]);

    press(pad2, PAD.X);
    keys.update();
    expect([0, 1, 2].map((index) => hub.justPressed(index))).toEqual([false, false, true]);
    expect([hub.isHolding(0), hub.isHolding(2)]).toEqual([false, true]);
    // Held is not pressed again; a second button on the same pad is not a new player either.
    press(pad2, PAD.Y);
    keys.update();
    expect(hub.justPressed(2)).toBe(false);

    press(pad0, PAD.RT);
    press(pad2, PAD.X, false);
    press(pad2, PAD.Y, false);
    keys.update();
    expect([0, 1, 2].map((index) => hub.justPressed(index))).toEqual([true, false, false]);
    expect(hub.pad(2)).toBe(pad2);
    expect(hub.pad(1)).toBeNull();

    pad2.connected = false;
    keys.update();
    expect([...hub.connected]).toEqual([0]);
    expect(hub.pad(2)).toBeNull();
    // And none of it was the keyboard player's.
    expect([keys.gamepadConnected, keys.anyPress, keys.lastDevice]).toEqual([false, false, 'keyboard']);
  });
});
