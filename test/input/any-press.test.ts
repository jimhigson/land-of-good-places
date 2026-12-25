import { describe, expect, it } from 'vitest';
import { InputSystem } from '../../src/core/input/InputSystem';

/** "Any press skips it" (#1071): `anyPress` hears every key once, and a swallowed frame tells nobody else. */
function fresh(): { input: InputSystem; key(type: 'keydown' | 'keyup', code: string): void } {
  const target = new EventTarget();
  const input = new InputSystem();
  input.attach(target as unknown as Window);
  return {
    input,
    key(type, code) {
      const event = new Event(type, { cancelable: true });
      for (const [name, value] of Object.entries({ code, repeat: false, target: null })) Object.defineProperty(event, name, { value });
      target.dispatchEvent(event);
    },
  };
}

describe('anyPress', () => {
  it.each(['KeyE', 'Space', 'Escape', 'KeyW', 'ArrowLeft', 'F9', 'KeyG'])('hears %s go down, once', (code) => {
    const { input, key } = fresh();
    input.update();
    expect(input.anyPress).toBe(false);
    key('keydown', code);
    input.update();
    expect(input.anyPress).toBe(true);
    input.update();
    expect(input.anyPress).toBe(false);
    key('keyup', code);
    input.update();
    expect(input.anyPress).toBe(false);
  });

  it('a swallowed frame neither walks, hops, pauses nor presses a chip', () => {
    const { input, key } = fresh();
    for (const code of ['KeyW', 'Space', 'Escape', 'KeyE']) key('keydown', code);
    input.update();
    expect(input.moveAmount).toBeGreaterThan(0);
    input.swallow();
    expect([input.moveAmount, input.manualMoveActive, input.justPressed('jump'), input.justPressed('menu'), input.takeInteractPress()]).toEqual([0, false, false, false, false]);
  });
});
