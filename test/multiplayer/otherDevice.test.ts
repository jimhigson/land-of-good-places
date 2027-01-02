import { describe, expect, it } from 'vitest';
import type { PlayerDevices } from '../../src/game/session/deviceSplit';
import { giveDevice, keyboardIsNobodys, OFFER_KEYBOARD, OFFER_TOUCH, offersFor, stranded, type DeviceHolder } from '../../src/game/session/otherDevice';

/** A child with these devices, whose controller is there or not. */
function child(devices: PlayerDevices, padThere = true): DeviceHolder & { keyboardSet: boolean[] } {
  const keyboardSet: boolean[] = [];
  return { devices, keyboardSet, input: { gamepadConnected: padThere, setKeyboard: (hers) => keyboardSet.push(hers) } };
}

const DESK_ONE: PlayerDevices = { keyboard: true, mouse: true, gamepad: 0, touch: true };
const PAD_ONLY: PlayerDevices = { keyboard: false, mouse: false, gamepad: 1, touch: false };

describe('a pad-only child whose pad is gone can be given something else (mp/s3-pause)', () => {
  it('she is stranded only while her controller is away and is all she has', () => {
    expect(stranded(child(PAD_ONLY, true), false)).toBe(false);
    expect(stranded(child(PAD_ONLY, false), false)).toBe(true);
    expect(stranded(child(DESK_ONE, false), false), 'the mouse and the keyboard are still hers').toBe(false);
    expect(stranded(child({ ...PAD_ONLY, touch: true }, false), true), 'her half of the glass is still hers').toBe(false);
  });

  it('the keyboard is offered from a child who keeps her mouse, and given: one has it, the other no longer', () => {
    const one = child(DESK_ONE);
    const two = child(PAD_ONLY, false);
    expect(offersFor(1, [one, two], false)).toBe(OFFER_KEYBOARD);
    expect(offersFor(0, [one, two], false), 'player one is not stranded').toBe(0);
    giveDevice(1, OFFER_KEYBOARD, [one, two]);
    expect([one.devices.keyboard, two.devices.keyboard]).toEqual([false, true]);
    expect([one.keyboardSet, two.keyboardSet]).toEqual([[false], [true]]);
    expect(one.devices.mouse).toBe(true);
    expect(stranded(two, false)).toBe(false);
  });

  it('never from a child who has only the keyboard', () => {
    const one = child({ keyboard: true, mouse: false, gamepad: false, touch: false });
    const two = child(PAD_ONLY, false);
    expect(offersFor(1, [one, two], false)).toBe(0);
    // Nor from one whose own controller is away too and has nothing else.
    const alsoAway = child({ keyboard: true, mouse: false, gamepad: 0, touch: false }, false);
    expect(offersFor(1, [alsoAway, two], false)).toBe(0);
  });

  it('a keyboard nobody has is offered, and the glass on a machine that has it', () => {
    const one = child({ keyboard: false, mouse: false, gamepad: 0, touch: true });
    const two = child(PAD_ONLY, false);
    expect(keyboardIsNobodys([one, two])).toBe(true);
    expect(offersFor(1, [one, two], true)).toBe(OFFER_KEYBOARD | OFFER_TOUCH);
    giveDevice(1, OFFER_TOUCH, [one, two]);
    expect(two.devices.touch).toBe(true);
    expect(two.keyboardSet).toEqual([]);
    expect(stranded(two, true)).toBe(false);
  });
});
