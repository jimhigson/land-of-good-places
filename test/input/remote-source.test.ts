import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAME_ACTIONS, type GameAction, type InteractFreeAction } from '../../src/core/input/actions';
import { actionBit, blankFrame, type ControlFrame } from '../../src/core/input/ControlFrame';
import { InputSystem } from '../../src/core/input/InputSystem';
import { STANDARD_PAD, WHOLE_KEYBOARD } from '../../src/core/input/layouts';
import { GamepadSource } from '../../src/core/input/sources/GamepadSource';
import { KeyboardSource } from '../../src/core/input/sources/KeyboardSource';
import { RemoteSource } from '../../src/core/input/sources/RemoteSource';
import { ScriptedSource } from '../../src/core/input/sources/ScriptedSource';
import { machine, PAD, press } from './machine';

/**
 * **A player's controls need no device on this machine** (two players,
 * 1 January 2027): what a source writes is a plain `ControlFrame`, so it can
 * be turned to text, sent, read back and handed to a `RemoteSource`, and the
 * controls built on that answer as the ones built on the device do. Nothing
 * sends anything yet; this is the door a network is left.
 */
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const FREE = GAME_ACTIONS.filter((action): action is InteractFreeAction => !action.startsWith('interact'));

/**
 * Everything the game reads of a player that a frame can carry. Not
 * `anyPress`: that hears a key that is no action at all, which is the
 * keyboard's to say and no frame's. Nor the pointer, a raw key or the pad
 * alone, which are this machine's for the same reason.
 */
function answers(input: InputSystem): unknown[] {
  return [
    input.moveX + 0,
    input.moveY + 0,
    input.moveAmount,
    input.manualMoveActive,
    input.peekX + 0,
    input.peekY + 0,
    GAME_ACTIONS.filter((action) => input.isDown(action)),
    FREE.filter((action) => input.justPressed(action)),
    FREE.filter((action) => input.justReleased(action)),
    GAME_ACTIONS.map((action) => input.value(action)),
    input.zoomStep(1 / 60),
    input.takeOtherChipPress(),
    input.takeInteractPress(),
  ];
}

const withNoDevices = (source: RemoteSource | ScriptedSource): InputSystem =>
  new InputSystem({ keyboard: false, mouse: false, gamepad: false, sources: [source] });

describe('a player on another machine', () => {
  it('answers as the player at the keyboard and controller does, from frames that went through JSON', () => {
    // Here: a keyboard and a controller, read as their sources read them, and the
    // controls one player would have over them.
    const m = machine();
    const here = new InputSystem({ devices: m.devices, mouse: false, gamepad: 0 });
    here.attach(m.window);
    const keys = new KeyboardSource(m.devices.keyboard, WHOLE_KEYBOARD);
    const stick = new GamepadSource(m.devices.gamepads, 0, STANDARD_PAD);
    const pad = m.plug(0, false);

    // There: the same two ways of asking, each fed only by text.
    const farKeys = new RemoteSource();
    const farStick = new RemoteSource();
    const there = new InputSystem({ keyboard: false, mouse: false, gamepad: false, sources: [farKeys, farStick] });

    const steps: (() => void)[] = [
      () => m.key('keydown', 'KeyW'),
      () => m.key('keydown', 'ShiftLeft'),
      () => {
        pad.axes[0] = 0.5;
        pad.axes[1] = 0.5;
      },
      () => m.key('keyup', 'KeyW'),
      () => press(pad, PAD.A),
      () => {
        pad.axes[2] = 0.9;
        m.key('keydown', 'KeyJ');
      },
      () => m.tap('KeyE'),
      () => press(pad, PAD.X),
      () => {
        pad.buttons[PAD.RT] = { pressed: false, value: 0.4 };
      },
      () => {
        pad.buttons[PAD.RT] = { pressed: true, value: 0.9 };
        m.key('keydown', 'Equal');
      },
      () => {
        press(pad, PAD.A, false);
        press(pad, PAD.X, false);
        m.key('keyup', 'ShiftLeft');
      },
      () => {
        pad.axes[0] = 0;
        pad.axes[1] = 0;
        pad.buttons[PAD.RT] = { pressed: false, value: 0 };
        m.key('keyup', 'Equal');
        m.key('keyup', 'KeyJ');
      },
      () => {},
    ];
    let seen = 0;
    for (const step of steps) {
      step();
      here.update();
      const sent: string[] = [keys, stick].map((source) => {
        const frame = blankFrame();
        source.read(frame);
        return JSON.stringify(frame);
      });
      farKeys.push(JSON.parse(sent[0]!) as ControlFrame);
      farStick.push(JSON.parse(sent[1]!) as ControlFrame);
      there.update();
      const local = answers(here);
      expect(answers(there)).toEqual(local);
      if (JSON.stringify(local) !== JSON.stringify(answers(withNoDevices(new RemoteSource())))) seen += 1;
    }
    // It compared something: nearly every step had her asking for something.
    expect(seen).toBeGreaterThanOrEqual(steps.length - 2);
  });

  it('a frame is the same frame after JSON', () => {
    const frame: ControlFrame = {
      moveX: 0.6,
      moveY: -0.8,
      peekX: 0.25,
      peekY: -1,
      held: actionBit('jump') | actionBit('zoomIn') | actionBit('interact'),
      pulled: actionBit('zoomIn'),
      zoomIn: 0.7,
      zoomOut: 0.1,
      hands: true,
    };
    expect(JSON.parse(JSON.stringify(frame))).toEqual(frame);
    const remote = new RemoteSource();
    remote.push(JSON.parse(JSON.stringify(frame)) as ControlFrame);
    const read = blankFrame();
    remote.read(read);
    expect(read).toEqual(frame);
  });

  it('a press that came and went between two of our frames is still one press', () => {
    const remote = new RemoteSource();
    const input = withNoDevices(remote);
    const frame = blankFrame();
    frame.held = actionBit('jump');
    remote.push(frame);
    frame.held = 0;
    remote.push(frame);
    input.update();
    expect([input.justPressed('jump'), input.isDown('jump')]).toEqual([true, true]);
    input.update();
    expect([input.justPressed('jump'), input.isDown('jump')]).toEqual([false, false]);
    // And with no new frame, what she last asked for stands.
    frame.held = actionBit('sprint');
    frame.moveY = 1;
    frame.hands = true;
    remote.push(frame);
    for (let i = 0; i < 3; i += 1) {
      input.update();
      expect([input.isDown('sprint'), input.moveY, input.manualMoveActive]).toEqual([true, 1, true]);
    }
    remote.drop();
    input.update();
    expect([input.isDown('sprint'), input.moveY, input.manualMoveActive]).toEqual([false, 0, false]);
  });

  it('what arrives is not trusted to be a frame', () => {
    const remote = new RemoteSource();
    const input = withNoDevices(remote);
    remote.push({
      moveX: 30,
      moveY: 40,
      peekX: Number.POSITIVE_INFINITY,
      peekY: -7,
      held: actionBit('jump') | (1 << 25),
      pulled: actionBit('menu') | actionBit('jump'),
      zoomIn: 9,
      zoomOut: Number.NaN,
      hands: 'yes',
    } as unknown as ControlFrame);
    const read = blankFrame();
    remote.read(read);
    expect(read).toEqual({ moveX: 0.6, moveY: 0.8, peekX: 0, peekY: -1, held: actionBit('jump'), pulled: actionBit('jump'), zoomIn: 1, zoomOut: 0, hands: false });
    remote.push({} as ControlFrame);
    remote.read(read);
    // (The jump of the frame before is still owed to whoever reads next: that read above was ours.)
    expect(read).toEqual(blankFrame());
    input.update();
    expect(input.moveAmount).toBe(0);
  });
});

describe('controls written by hand', () => {
  it('push, hold, tap and pull, in the words the game uses', () => {
    const script = new ScriptedSource();
    const input = withNoDevices(script);
    const down = (): GameAction[] => GAME_ACTIONS.filter((action) => input.isDown(action));

    script.move(3, 4).hold('sprint').tap('jump');
    input.update();
    expect([input.moveX, input.moveY, input.moveAmount, input.manualMoveActive]).toEqual([0.6, 0.8, 1, true]);
    expect([down(), input.justPressed('jump')]).toEqual([['jump', 'sprint'], true]);
    input.update();
    expect([down(), input.justPressed('jump'), input.justReleased('jump')]).toEqual([['sprint'], false, true]);

    script.move(0, 0).hold('sprint', false).pull('zoomOut', 1).tap('interact');
    input.update();
    expect([input.moveAmount, input.manualMoveActive, down()]).toEqual([0, false, ['interact', 'zoomOut']]);
    expect(input.takeInteractPress()).toBe(true);
    expect(input.zoomStep(1 / 60)).toBeLessThan(0);
    // A walk the game is making for her gives way to a script's push as to a real hand's.
    input.setNavigationMove(1, 0);
    expect(input.moveX).toBe(1);
    script.move(0, -1);
    input.update();
    input.setNavigationMove(1, 0);
    expect([input.moveX, input.moveY]).toEqual([0, -1]);

    script.rest();
    input.update();
    expect([down(), input.moveAmount]).toEqual([[], 0]);
  });
});
