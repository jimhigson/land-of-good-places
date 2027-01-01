import { describe, expect, it } from 'vitest';
import { EVERYTHING, playersFromLink, splitForTwo } from '../../src/game/session/deviceSplit';

/** Which of the machine's controls are whose: the mouse is always player one's, the keyboard can be player two's. */
describe('the device split', () => {
  const desk = { mouse: true, gamepads: 0 };
  const phone = { mouse: false, gamepads: 0 };

  it('is nobody\'s business with one player: every link without players=2', () => {
    expect(playersFromLink('', desk)).toBeNull();
    expect(playersFromLink('?pos=0,0&views=2', desk)).toBeNull();
    expect(playersFromLink('?players=1&p2=keyboard', desk)).toBeNull();
    expect(EVERYTHING).toEqual({ keyboard: true, mouse: true, gamepad: 'first' });
  });

  it('gives player two the keyboard where player one has a mouse or a controller', () => {
    for (const machine of [desk, { mouse: false, gamepads: 1 }, { mouse: true, gamepads: 2 }]) {
      const [one, two] = splitForTwo(machine);
      expect(one).toEqual({ keyboard: false, mouse: true, gamepad: 'first', touch: true });
      expect(two).toEqual({ keyboard: true, mouse: false, gamepad: false, touch: false });
    }
  });

  it('gives player two the second controller where player one has neither', () => {
    const [one, two] = splitForTwo(phone);
    expect(one).toEqual({ keyboard: true, mouse: true, gamepad: 0, touch: true });
    expect(two).toEqual({ keyboard: false, mouse: false, gamepad: 1, touch: false });
  });

  it('does as a link asks with &p2=', () => {
    expect(playersFromLink('?players=2&p2=pad0', desk)).toEqual([
      { keyboard: true, mouse: true, gamepad: 1, touch: true },
      { keyboard: false, mouse: false, gamepad: 0, touch: false },
    ]);
    expect(playersFromLink('?players=2&p2=pad1', desk)?.[1]).toEqual({ keyboard: false, mouse: false, gamepad: 1, touch: false });
    expect(playersFromLink('?players=2&p2=keyboard', phone)?.[1]).toEqual({ keyboard: true, mouse: false, gamepad: false, touch: false });
    expect(playersFromLink('?players=2&p2=nonsense', desk)).toEqual(splitForTwo(desk));
  });

  it('never gives the mouse to player two, and never one device to both', () => {
    for (const asked of [null, 'keyboard', 'pad0', 'pad1'] as const) {
      for (const machine of [desk, phone]) {
        const [one, two] = splitForTwo(machine, asked);
        expect(two.mouse).toBe(false);
        expect(one.mouse).toBe(true);
        expect(one.keyboard && two.keyboard).toBe(false);
        if (one.gamepad !== false && two.gamepad !== false) expect(one.gamepad).not.toBe(two.gamepad);
      }
    }
  });
});
