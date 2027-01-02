import { vi } from 'vitest';
import { InputDevices } from '../../src/core/input/devices/InputDevices';
import { mouseLook } from '../../src/core/input/mouseLook';

/**
 * **One machine for two players' controls to share, with no browser**: a real
 * `EventTarget` for its window, pads of the shape the browser reports, and one
 * `InputDevices` over them. Not a test: the two-player input tests' rig.
 */
export interface FakePad {
  index: number;
  connected: boolean;
  mapping: string;
  axes: number[];
  buttons: { pressed: boolean; value: number }[];
}

export function machine() {
  const target = new EventTarget();
  const pads: (FakePad | null)[] = [null, null, null, null];
  let padReads = 0;
  vi.stubGlobal('navigator', {
    getGamepads: () => {
      padReads += 1;
      return pads;
    },
  });
  // The mouse's look-around is the browser's pointer lock: nothing of it here.
  for (const method of ['attach', 'detach', 'beginFrame', 'release', 'begin'] as const) vi.spyOn(mouseLook, method).mockImplementation(() => {});

  const send = (type: string, props: Record<string, unknown> = {}): void => {
    const event = new Event(type, { cancelable: true });
    for (const [name, value] of Object.entries(props)) Object.defineProperty(event, name, { value });
    target.dispatchEvent(event);
  };

  return {
    window: target as unknown as Window,
    devices: new InputDevices(),
    pads,
    /** How many times the browser was asked for its controllers since the last ask. */
    takePadReads(): number {
      const reads = padReads;
      padReads = 0;
      return reads;
    },
    send,
    key: (type: 'keydown' | 'keyup', code: string) => send(type, { code, repeat: false, target: null, timeStamp: 0 }),
    tap(code: string): void {
      send('keydown', { code, repeat: false, target: null, timeStamp: 0 });
      send('keyup', { code });
    },
    /** A pointer of this kind goes down, and for a mouse its button with it. */
    pointer(pointerType: 'mouse' | 'touch', x: number, y: number): void {
      send('pointerdown', { pointerType, button: 0, clientX: x, clientY: y, target: null });
      if (pointerType === 'mouse') send('mousedown', { button: 0 });
    },
    plug(index: number, announce = true): FakePad {
      const pad: FakePad = {
        index,
        connected: true,
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      };
      pads[index] = pad;
      if (announce) send('gamepadconnected', { gamepad: { index } });
      return pad;
    },
    unplug(index: number): void {
      pads[index] = null;
      send('gamepaddisconnected', { gamepad: { index } });
    },
  };
}

export function press(pad: FakePad, index: number, down = true): void {
  pad.buttons[index] = { pressed: down, value: down ? 1 : 0 };
}

/** The standard mapping's buttons, by what the park calls them. */
export const PAD = { A: 0, B: 1, X: 2, Y: 3, RB: 5, LT: 6, RT: 7 } as const;
