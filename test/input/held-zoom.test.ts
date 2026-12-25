import '../../scripts/headless-dom.mjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { Controls } from '../../src/core/input/Controls';
import { KEY_ZOOM_RATE, TAP_ZOOM, TRIGGER_ZOOM_RATE } from '../../src/core/input/HoldZoom';
import { InputSystem } from '../../src/core/input/InputSystem';

/**
 * **Holding a zoom button, on the real `InputSystem`**: real key events and a
 * pad of the shape the browser reports. What is measured is what the park and
 * the map are both handed.
 */

const RT = 7;
const LT = 6;
const pad = { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
let input: InputSystem;
let keys: EventTarget;

const key = (type: 'keydown' | 'keyup', code: string, extra: object = {}): void => {
  const event = new Event(type, { cancelable: true });
  Object.defineProperty(event, 'code', { value: code });
  Object.assign(event, extra);
  keys.dispatchEvent(event);
};
const pull = (index: number, value: number): void => {
  pad.buttons[index] = { pressed: value > 0, value };
};
/** Everything zoomed over `seconds` at `fps`. */
const zoomed = (seconds: number, fps: number): number => {
  let total = 0;
  for (let i = 0; i < Math.round(seconds * fps); i += 1) {
    input.update();
    total += input.zoomStep(1 / fps);
  }
  return total;
};

beforeEach(() => {
  pad.buttons.forEach((_, i) => pull(i, 0));
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [pad] } });
  keys = new EventTarget();
  input = new InputSystem();
  input.attach(keys as unknown as Window);
});

describe('zooming by holding a button', () => {
  it.each([60, 120, 24])('is as fast at %i frames a second', (fps) => {
    key('keydown', 'Equal');
    expect(zoomed(1, fps)).toBeCloseTo(KEY_ZOOM_RATE, 6);
    key('keyup', 'Equal');
    zoomed(0.5, fps);
    pull(RT, 1);
    expect(zoomed(1, fps)).toBeCloseTo(TRIGGER_ZOOM_RATE, 6);
    pull(RT, 0);
    expect(zoomed(1, fps)).toBe(0);
  });

  it('goes faster the further a trigger is pulled, and out as well as in', () => {
    const speeds = [0.02, 0.25, 0.5, 0.75, 1].map((travel) => {
      pull(LT, travel);
      const speed = -zoomed(1, 60);
      pull(LT, 0);
      zoomed(0.5, 60);
      return speed;
    });
    expect(speeds[0]).toBeCloseTo(0, 9);
    for (let i = 1; i < speeds.length; i += 1) expect(speeds[i]!).toBeGreaterThan(speeds[i - 1]! + 0.1);
    expect(speeds[4]!).toBeGreaterThan(KEY_ZOOM_RATE * 2);
  });

  it.each([60, 120])('gives a quick tap one small step at %i frames a second, however short', (fps) => {
    key('keydown', 'Minus');
    key('keyup', 'Minus');
    expect(zoomed(1, fps)).toBeCloseTo(-TAP_ZOOM, 6);
    key('keydown', 'Equal');
    const held = zoomed(0.1, fps);
    key('keyup', 'Equal');
    expect(held + zoomed(1, fps)).toBeCloseTo(TAP_ZOOM, 6);
  });

  it('gives a hold nothing extra when it is let go', () => {
    key('keydown', 'Equal');
    zoomed(1, 60);
    key('keyup', 'Equal');
    expect(zoomed(1, 60)).toBe(0);
  });
});

describe('who has the controls', () => {
  it('gives them to the first owner that says yes, and nothing after it hears them', () => {
    let first = false;
    const heard: string[] = [];
    const controls = new Controls([
      { name: 'first', control: (from) => first && (from.justPressed('jump') && heard.push('first'), true) },
      { name: 'second', control: (from) => (from.justPressed('jump') && heard.push('second'), false) },
    ]);
    const press = (): boolean => {
      key('keydown', 'Space');
      input.update();
      const parks = controls.give(input, 1 / 60);
      key('keyup', 'Space');
      return parks;
    };
    expect(press()).toBe(true);
    expect(input.isDown('jump')).toBe(true);
    expect(controls.holder).toBe('park');
    input.update();
    first = true;
    expect(press()).toBe(false);
    expect([input.isDown('jump'), input.justPressed('jump'), input.value('jump')]).toEqual([false, false, 0]);
    expect(controls.holder).toBe('first');
    expect(heard).toEqual(['second', 'first']);
  });

  it("leaves the browser's own shortcuts alone", () => {
    key('keydown', 'KeyM', { metaKey: true });
    input.update();
    expect(input.justPressed('map')).toBe(false);
    key('keydown', 'KeyM');
    input.update();
    expect(input.justPressed('map')).toBe(true);
  });
});
