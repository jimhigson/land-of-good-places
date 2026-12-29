import { expect, it } from 'vitest';
import { InputSystem } from '../../src/core/input/InputSystem.ts';

/** At the chips stall K, M, S and A are the sauces (Jim, 28 December 2026), and nowhere else. */
function fresh() {
  const target = new EventTarget();
  const input = new InputSystem();
  input.attach(target as unknown as Window);
  const key = (type: 'keydown' | 'keyup', code: string): void => {
    const event = new Event(type, { cancelable: true });
    for (const [name, value] of Object.entries({ code, repeat: false, target: null })) Object.defineProperty(event, name, { value });
    target.dispatchEvent(event);
  };
  return { input, key };
}
const SAUCES = new Set(['KeyA', 'KeyK', 'KeyM', 'KeyS']);

it('a claimed key is heard by its owner, and neither walks nor opens the map', () => {
  const { input, key } = fresh();
  input.claimKeys(SAUCES);
  for (const code of SAUCES) key('keydown', code);
  input.update();
  expect(input.moveAmount).toBe(0);
  expect(input.justPressed('map')).toBe(false);
  for (const code of SAUCES) expect(input.keyJustPressed(code), code).toBe(true);
  // The arrows are as ever.
  key('keydown', 'ArrowLeft');
  input.update();
  expect(input.moveX).toBeLessThan(0);
});

it('one held as they are given back, or taken, means nothing until it is let go', () => {
  const { input, key } = fresh();
  input.claimKeys(SAUCES);
  key('keydown', 'KeyS');
  key('keydown', 'KeyM');
  input.update();
  input.claimKeys(null);
  for (let i = 0; i < 3; i += 1) {
    input.update();
    expect([input.moveAmount, input.justPressed('map')]).toEqual([0, false]);
  }
  for (const code of ['KeyS', 'KeyM']) key('keyup', code);
  input.update();
  for (const code of ['KeyS', 'KeyM']) key('keydown', code);
  input.update();
  expect(input.moveAmount).toBeGreaterThan(0);
  expect(input.justPressed('map')).toBe(true);
  // Walking, and then at the stall.
  input.claimKeys(SAUCES);
  input.update();
  expect(input.moveAmount).toBe(0);
});
