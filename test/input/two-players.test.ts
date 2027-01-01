import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputSystem, PAD_PRESS } from '../../src/core/input/InputSystem';
import { machine, PAD, press } from './machine';

/**
 * **Two players on one machine each have controls of their own** (two
 * players, 1 January 2027): two `InputSystem`s over one `InputDevices`, one
 * given only the keyboard and the other only the controller at index 1.
 *
 * Before the controls were split there was one merged state, so these could
 * not be asked at all: a key and a stick moved the same "she".
 */
function twoPlayers() {
  const m = machine();
  const keys = new InputSystem({ devices: m.devices, mouse: false, gamepad: false });
  const stick = new InputSystem({ devices: m.devices, keyboard: false, mouse: false, gamepad: 1 });
  keys.attach(m.window);
  stick.attach(m.window);
  const pad = m.plug(1);
  const frame = (): void => {
    keys.update();
    stick.update();
  };
  frame();
  return { ...m, keys, stick, pad, frame };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("two players' controls on one machine", () => {
  it("a key moves only the keyboard's player, and the stick only the controller's", () => {
    const { keys, stick, pad, key, frame } = twoPlayers();
    key('keydown', 'KeyW');
    frame();
    expect([keys.moveX, keys.moveY, keys.manualMoveActive]).toEqual([0, 1, true]);
    expect([stick.moveX, stick.moveY, stick.moveAmount, stick.manualMoveActive]).toEqual([0, 0, 0, false]);

    key('keyup', 'KeyW');
    pad.axes[0] = -1;
    frame();
    expect([keys.moveX, keys.moveY, keys.manualMoveActive]).toEqual([0, 0, false]);
    // (A stick's resting axis is a signed nought once it is turned to "forward": `+ 0` is only for the comparison.)
    expect([stick.moveX, stick.moveY + 0, stick.manualMoveActive]).toEqual([-1, 0, true]);

    // Both at once, each her own way.
    key('keydown', 'KeyD');
    pad.axes[0] = 0;
    pad.axes[1] = 1;
    frame();
    expect([keys.moveX, keys.moveY]).toEqual([1, 0]);
    expect([stick.moveX, stick.moveY]).toEqual([0, -1]);
  });

  it('each keeps her own edges', () => {
    const { keys, stick, pad, key, frame } = twoPlayers();
    key('keydown', 'Space');
    frame();
    expect([keys.justPressed('jump'), stick.justPressed('jump')]).toEqual([true, false]);
    // She holds it; the other presses hers a frame later: that is a press of hers alone.
    press(pad, PAD.A);
    frame();
    expect([keys.justPressed('jump'), stick.justPressed('jump')]).toEqual([false, true]);
    expect([keys.isDown('jump'), stick.isDown('jump')]).toEqual([true, true]);
    key('keyup', 'Space');
    frame();
    expect([keys.justReleased('jump'), stick.justReleased('jump')]).toEqual([true, false]);
    expect([keys.isDown('jump'), stick.isDown('jump')]).toEqual([false, true]);

    // The use button in the same frame: one press each, and taking one leaves the other.
    key('keydown', 'KeyE');
    press(pad, PAD.Y);
    frame();
    expect(keys.takeInteractPress()).toBe(true);
    expect(keys.takeInteractPress()).toBe(false);
    expect(stick.takeInteractPress()).toBe(true);
  });

  it("a menu that has one player's controls leaves the other's alone", () => {
    const { keys, stick, pad, key, frame } = twoPlayers();
    key('keydown', 'Space');
    key('keydown', 'KeyW');
    press(pad, PAD.A);
    pad.axes[1] = -1;
    frame();
    keys.silence();
    expect([keys.isDown('jump'), keys.justPressed('jump'), keys.moveAmount]).toEqual([false, false, 0]);
    expect([stick.isDown('jump'), stick.justPressed('jump'), stick.moveAmount]).toEqual([true, true, 1]);

    // And the other way about, with everything swallowed.
    press(pad, PAD.A, false);
    frame();
    press(pad, PAD.A);
    press(pad, PAD.Y);
    key('keydown', 'KeyE');
    frame();
    stick.swallow();
    expect([stick.isDown('jump'), stick.moveAmount, stick.takeInteractPress()]).toEqual([false, 0, false]);
    expect([keys.isDown('jump'), keys.moveAmount, keys.takeInteractPress()]).toEqual([true, 1, true]);
  });

  it('reads the hardware once a frame, and a tap shorter than a frame is not used up by whoever reads first', () => {
    const { keys, stick, pad, tap, takePadReads } = twoPlayers();
    takePadReads();
    // The controller's player reads first this time: the keys are still there for the second.
    tap('Space');
    press(pad, PAD.B);
    stick.update();
    keys.update();
    expect(takePadReads()).toBe(1);
    expect(keys.justPressed('jump')).toBe(true);
    expect(stick.justPressed('cancel')).toBe(true);
    stick.update();
    keys.update();
    expect(takePadReads()).toBe(1);
    expect([keys.justPressed('jump'), keys.isDown('jump')]).toEqual([false, false]);
    // One player alone, twice running, is two frames.
    keys.update();
    keys.update();
    expect(takePadReads()).toBe(2);
  });

  it('knows which of her own devices each is using, whatever the other touches', () => {
    const m = machine();
    const mouse = new InputSystem({ devices: m.devices, keyboard: false, gamepad: false });
    const keys = new InputSystem({ devices: m.devices, mouse: false, gamepad: false });
    const stick = new InputSystem({ devices: m.devices, keyboard: false, mouse: false, gamepad: 0 });
    for (const each of [mouse, keys, stick]) each.attach(m.window);
    const frame = (): void => [mouse, keys, stick].forEach((each) => each.update());

    // Before anything is touched: only a controller's player is shown a controller's buttons.
    expect([mouse.lastDevice, keys.lastDevice, stick.lastDevice]).toEqual(['keyboard', 'keyboard', 'gamepad']);
    expect([mouse.keyboardInUse, keys.keyboardInUse, stick.keyboardInUse]).toEqual([false, true, false]);

    m.pointer('mouse', 10, 20);
    frame();
    expect([mouse.mouseInUse, keys.mouseInUse, stick.mouseInUse]).toEqual([true, false, false]);

    // The other child presses a key: the mouse's player keeps the buttons on her screen.
    m.key('keydown', 'KeyW');
    frame();
    expect([mouse.mouseInUse, keys.mouseInUse]).toEqual([true, false]);
    expect([mouse.keyboardInUse, keys.keyboardInUse]).toEqual([false, true]);

    // A controller somebody else holds changes neither.
    const pad = m.plug(0);
    press(pad, PAD.A);
    frame();
    expect([mouse.lastDevice, keys.lastDevice, stick.lastDevice]).toEqual(['keyboard', 'keyboard', 'gamepad']);
    expect([mouse.mouseInUse, keys.keyboardInUse]).toEqual([true, true]);
    expect([mouse.gamepadConnected, keys.gamepadConnected, stick.gamepadConnected]).toEqual([false, false, true]);
    expect([mouse.gamepadFrame, keys.gamepadFrame]).toEqual([null, null]);
    expect(stick.gamepadFrame?.held.has('jump')).toBe(true);
  });

  it("the keyboard's keys and the mouse's press are only their player's to hear, claim and take", () => {
    const m = machine();
    const desk = new InputSystem({ devices: m.devices, gamepad: false });
    const stick = new InputSystem({ devices: m.devices, keyboard: false, mouse: false, gamepad: 0 });
    desk.attach(m.window);
    stick.attach(m.window);
    const frame = (): void => {
      desk.update();
      stick.update();
    };
    frame();

    // The controller's player is at the chips stall: her sauces are not the other's W.
    stick.claimKeys(new Set(['KeyW']));
    m.key('keydown', 'KeyW');
    m.key('keydown', 'Digit1');
    frame();
    expect(desk.moveY).toBe(1);
    expect([desk.keyJustPressed('Digit1'), stick.keyJustPressed('Digit1')]).toEqual([true, false]);
    expect([desk.anyPress, stick.anyPress]).toEqual([true, false]);

    m.pointer('mouse', 300, 200);
    frame();
    expect(stick.pointerPress).toBeNull();
    stick.takePointerPress();
    stick.takeAnyPress();
    expect(desk.pointerPress).toEqual({ x: 300, y: 200 });
    desk.takePointerPress();
    expect(desk.pointerPress).toBeNull();

    // The ride's hold on the right button's menu is the mouse player's ride's alone.
    const menu = (): boolean => {
      const event = new Event('contextmenu', { cancelable: true });
      (m.window as unknown as EventTarget).dispatchEvent(event);
      return event.defaultPrevented;
    };
    stick.setMouseCaptureActive(true);
    expect(menu()).toBe(false);
    desk.setMouseCaptureActive(true);
    expect(menu()).toBe(true);
  });

  it('says a controller was pressed once for each player who pressed hers', () => {
    const m = machine();
    const first = new InputSystem({ devices: m.devices, keyboard: false, mouse: false, gamepad: 0 });
    const second = new InputSystem({ devices: m.devices, keyboard: false, mouse: false, gamepad: 1 });
    first.attach(m.window);
    second.attach(m.window);
    let said = 0;
    (m.window as unknown as EventTarget).addEventListener(PAD_PRESS, () => (said += 1));
    const pad0 = m.plug(0);
    const pad1 = m.plug(1);
    first.update();
    second.update();
    expect(said).toBe(0);
    press(pad0, PAD.A);
    first.update();
    second.update();
    expect(said).toBe(1);
    press(pad1, PAD.A);
    first.update();
    second.update();
    expect(said).toBe(2);
    first.update();
    second.update();
    expect(said).toBe(2);
  });

  it('goes on listening for one player when the other stops', () => {
    const { keys, stick, pad, key, frame } = twoPlayers();
    stick.detach();
    key('keydown', 'KeyA');
    pad.axes[0] = 1;
    frame();
    expect(keys.moveX).toBe(-1);
    // Her controller is still read (that needs no listener); it is the keys that stop with the last to go.
    expect(stick.moveX).toBe(1);
    keys.detach();
    key('keyup', 'KeyA');
    key('keydown', 'KeyD');
    frame();
    expect(keys.moveX).toBe(-1);
  });
});
