import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAME_ACTIONS, type GameAction, type InteractFreeAction } from '../../src/core/input/actions';
import { InputSystem, PAD_PRESS } from '../../src/core/input/InputSystem';
import { mouseLook } from '../../src/core/input/mouseLook';

/**
 * **`new InputSystem()` with no arguments answers exactly as it did before the
 * controls were split into devices, sources and a player's controls** (two
 * players, 1 January 2027).
 *
 * A script of real events through a real `EventTarget`, pads of the shape the
 * browser reports, and every call the game makes on its controls; after each
 * frame everything a reader can ask is written down as one line. The lines are
 * compared with `no-argument-transcript.json`, which was **written by the class
 * as it was before the split** (commit 1be0869) and is never to be regenerated
 * to make a change pass: a difference is a change in how one player's controls
 * behave.
 *
 * Two parts: a script written by hand, kept whole so a difference can be read,
 * and a few thousand frames of seeded random events kept as a digest per
 * hundred frames. To see the frames of a digest that differs, set
 * `LGP_INPUT_TRANSCRIPT_DUMP` to a file path on both sides and compare.
 *
 * What it does not cover: the browser's own pointer lock (`mouseLook` is
 * replaced by a recorder, so what is pinned is when the controls call it, and
 * with what), and anything in `PointerControls`.
 */

interface Pad {
  index: number;
  connected: boolean;
  mapping: string;
  axes: number[];
  buttons: { pressed: boolean; value: number }[];
}

const newPad = (index: number): Pad => ({
  index,
  connected: true,
  mapping: 'standard',
  axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
});

const FREE_ACTIONS = GAME_ACTIONS.filter(
  (action): action is InteractFreeAction => action !== 'interact' && action !== 'interactSecond' && action !== 'interactThird',
);
/** Bound keys of every kind, two that are bound to nothing, and the telly's. */
const CODES = [
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'Enter', 'KeyE', 'KeyF', 'KeyR', 'Escape', 'Backspace', 'KeyI', 'KeyB', 'KeyM', 'KeyP',
  'ShiftLeft', 'ShiftRight', 'Equal', 'NumpadAdd', 'Minus', 'NumpadSubtract', 'F3',
  'KeyJ', 'KeyL', 'KeyK', 'KeyU', 'F9', 'KeyG', 'Digit1',
];
const SAUCES: ReadonlySet<string> = new Set(['KeyA', 'KeyK', 'KeyM', 'KeyS']);
const ARROWS: ReadonlySet<string> = new Set(['ArrowUp', 'ArrowDown', 'Space']);

type Take = 'interact' | 'chip' | 'pointer' | 'any';
interface FrameAsk {
  /** Passed to `claimKeys` before the update, as `Screens.claimKeys` does. */
  claim?: ReadonlySet<string> | null;
  gate?: 'silence' | 'swallow';
  /** Tap-to-move's push, after the update. */
  nav?: readonly [number, number];
  take?: readonly Take[];
  /** Nobody asks the zoom this frame. */
  noZoom?: true;
  dt?: number;
}

function rig(touchScreen: boolean) {
  const target = new EventTarget();
  const pads: (Pad | null)[] = [null, null, null, null];
  const lines: string[] = [];
  /** What the controls said to the world since the last frame was written down. */
  let said: string[] = [];
  let prevented: boolean[] = [];
  let looking = false;
  let escapeIsTheBrowsers = false;
  let padReads = 0;

  vi.stubGlobal('navigator', {
    maxTouchPoints: touchScreen ? 1 : 0,
    getGamepads: () => {
      padReads += 1;
      return pads;
    },
  });
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
  vi.spyOn(mouseLook, 'attach').mockImplementation(() => void said.push('look.attach'));
  vi.spyOn(mouseLook, 'detach').mockImplementation(() => void said.push('look.detach'));
  vi.spyOn(mouseLook, 'beginFrame').mockImplementation(() => void said.push('look.frame'));
  vi.spyOn(mouseLook, 'release').mockImplementation(() => void said.push('look.release'));
  vi.spyOn(mouseLook, 'begin').mockImplementation((from) => void said.push(`look.begin:${(from as { tagName?: string } | null)?.tagName ?? 'null'}`));
  vi.spyOn(mouseLook, 'tookEscape').mockImplementation(() => {
    said.push('look.escape');
    return escapeIsTheBrowsers;
  });
  vi.spyOn(mouseLook, 'looking', 'get').mockImplementation(() => looking);
  target.addEventListener(PAD_PRESS, () => said.push('padPress'));

  const input = new InputSystem();
  input.attach(target as unknown as Window);

  const send = (type: string, props: Record<string, unknown> = {}): void => {
    const event = new Event(type, { cancelable: true });
    for (const [name, value] of Object.entries(props)) Object.defineProperty(event, name, { value });
    target.dispatchEvent(event);
    prevented.push(event.defaultPrevented);
  };

  const names = (held: (action: GameAction) => boolean): string => GAME_ACTIONS.filter(held).join(',');
  const inUse = (): unknown[] => [input.lastDevice, input.mouseInUse, input.keyboardInUse, input.gamepadConnected];

  const frame = (label: string, ask: FrameAsk = {}): void => {
    const before = inUse();
    if (ask.claim !== undefined) input.claimKeys(ask.claim);
    padReads = 0;
    input.update();
    if (ask.gate === 'silence') input.silence();
    if (ask.gate === 'swallow') input.swallow();
    if (ask.nav) input.setNavigationMove(ask.nav[0], ask.nav[1]);
    const pad = input.gamepadFrame;
    const press = input.pointerPress;
    const answers: unknown[] = [
      input.moveX,
      input.moveY,
      input.moveAmount,
      input.manualMoveActive,
      input.peekX,
      input.peekY,
      names((action) => input.isDown(action)),
      FREE_ACTIONS.filter((action) => input.justPressed(action)).join(','),
      FREE_ACTIONS.filter((action) => input.justReleased(action)).join(','),
      GAME_ACTIONS.filter((action) => input.value(action) !== 0).map((action) => `${action}=${input.value(action)}`).join(','),
      ask.noZoom ? 'unasked' : input.zoomStep(ask.dt ?? 1 / 60),
      input.anyPress,
      press ? [press.x, press.y] : null,
      input.navigationHop,
      CODES.filter((code) => input.keyJustPressed(code)).join(','),
      pad ? [pad.x, pad.y, names((action) => pad.held.has(action))] : null,
      inUse(),
      input.snapshot(),
      padReads,
    ];
    const took: unknown[] = [];
    for (const take of ask.take ?? []) {
      if (take === 'interact') took.push(input.takeInteractPress(), input.takeInteractPress());
      if (take === 'chip') took.push(input.takeOtherChipPress(), input.takeOtherChipPress());
      if (take === 'pointer') {
        input.takePointerPress();
        took.push(input.pointerPress);
      }
      if (take === 'any') {
        input.takeAnyPress();
        took.push(input.anyPress, input.pointerPress);
      }
    }
    lines.push(`${label} ${JSON.stringify([before, said, prevented, answers, took])}`);
    said = [];
    prevented = [];
  };

  return {
    input,
    target,
    lines,
    pads,
    frame,
    send,
    key: (type: 'keydown' | 'keyup', code: string, extra: Record<string, unknown> = {}) => send(type, { code, repeat: false, target: null, timeStamp: 0, ...extra }),
    pointer: (pointerType: string, button = 0, x = 0, y = 0, tagName = 'CANVAS') =>
      send('pointerdown', { pointerType, button, clientX: x, clientY: y, target: { tagName } }),
    mouse: (type: 'mousedown' | 'mouseup', button: number) => send(type, { button }),
    plug(index: number, announce = true): Pad {
      const pad = newPad(index);
      pads[index] = pad;
      if (announce) send('gamepadconnected', { gamepad: { index } });
      return pad;
    },
    unplug(index: number, announce = true): void {
      pads[index] = null;
      if (announce) send('gamepaddisconnected', { gamepad: { index } });
    },
    look(now: boolean): void {
      looking = now;
    },
    escapeIsTheBrowsers(now: boolean): void {
      escapeIsTheBrowsers = now;
    },
  };
}

type Rig = ReturnType<typeof rig>;

const press = (pad: Pad, index: number, value = 1, pressed = value > 0): void => {
  pad.buttons[index] = { pressed, value };
};

/** One player at a desk, then a controller, a mouse, a finger, and everything the game asks of them. */
function byHand(r: Rig): void {
  const { input, frame, key, pointer, mouse } = r;
  frame('nothing yet');

  // Walking, and a diagonal that is no faster.
  key('keydown', 'KeyW');
  frame('W down');
  frame('W held');
  key('keydown', 'KeyD');
  frame('W and D');
  key('keyup', 'KeyW');
  key('keyup', 'KeyD');
  frame('let go');
  key('keydown', 'ArrowDown');
  frame('down arrow walks back and ducks');
  key('keyup', 'ArrowDown');
  key('keydown', 'KeyA');
  key('keydown', 'KeyD');
  frame('left and right are nowhere, and still her hands');
  key('keyup', 'KeyA');
  key('keyup', 'KeyD');

  // A press shorter than a frame; a hold; a release.
  key('keydown', 'Escape');
  key('keyup', 'Escape');
  frame('Escape tapped inside a frame');
  frame('and gone');
  key('keydown', 'Space');
  frame('Space down');
  frame('Space held');
  key('keyup', 'Space');
  frame('Space up');

  // The use button and the other chips.
  key('keydown', 'Enter');
  frame('Enter', { take: ['interact'] });
  key('keyup', 'Enter');
  key('keydown', 'KeyE');
  key('keydown', 'KeyF');
  frame('E and F', { take: ['chip', 'interact'] });
  key('keyup', 'KeyE');
  key('keyup', 'KeyF');
  key('keydown', 'KeyR');
  frame('R', { take: ['chip'] });
  key('keyup', 'KeyR');

  // Keys that are not hers to hear, and ones that are nothing.
  key('keydown', 'KeyM', { metaKey: true });
  key('keydown', 'KeyI', { ctrlKey: true });
  key('keydown', 'KeyP', { altKey: true });
  key('keydown', 'KeyB', { repeat: true });
  frame("the browser's shortcuts and a repeat");
  key('keydown', 'KeyW', { target: { tagName: 'INPUT' } });
  key('keydown', 'Space', { target: { tagName: 'TEXTAREA' } });
  key('keydown', 'KeyE', { target: { isContentEditable: true } });
  frame('typing');
  key('keydown', 'ArrowUp', { target: { tagName: 'INPUT' } });
  key('keydown', 'Escape', { target: { tagName: 'INPUT' } });
  frame('up and Escape leave a one-line box');
  key('keyup', 'ArrowUp');
  key('keyup', 'Escape');
  key('keydown', 'F9');
  key('keydown', 'Digit1');
  frame('keys bound to nothing');
  key('keyup', 'F9');
  key('keyup', 'Digit1');
  key('keydown', 'KeyJ');
  key('keydown', 'KeyU');
  frame('looking about with J and U');
  key('keyup', 'KeyJ');
  key('keyup', 'KeyU');
  key('keydown', 'ShiftLeft');
  key('keydown', 'KeyW');
  frame('running');
  key('keyup', 'ShiftLeft');
  key('keyup', 'KeyW');
  frame('stopped');

  // The sauces' keys.
  key('keydown', 'KeyS');
  frame('S walks back');
  frame('S held as the keys are claimed', { claim: SAUCES });
  key('keydown', 'KeyM');
  key('keydown', 'ArrowLeft');
  frame('M is a sauce, the arrow an arrow', { claim: SAUCES });
  frame('given back with both held', { claim: null });
  key('keyup', 'KeyS');
  key('keydown', 'KeyS');
  frame('S let go and pressed again inside a frame', { claim: null });
  key('keyup', 'KeyM');
  key('keyup', 'KeyS');
  key('keyup', 'ArrowLeft');
  frame('all up', { claim: null });
  key('keydown', 'Space');
  frame('Space held as a different set is claimed', { claim: ARROWS });
  key('keyup', 'Space');
  frame('claimed still', { claim: ARROWS });
  frame('and back', { claim: null });

  // A controller.
  const first = r.plug(0);
  frame('a controller is plugged in');
  first.axes[0] = 0.15;
  first.axes[1] = -0.1;
  frame('its stick inside the dead zone');
  first.axes[0] = 0.5;
  first.axes[1] = -0.4;
  frame('a gentle push');
  first.axes[0] = 1;
  first.axes[1] = -1;
  frame('all the way into a corner');
  key('keydown', 'KeyS');
  frame('and S against it');
  first.axes[0] = 0.6;
  first.axes[1] = 0;
  frame('a gentler stick loses to the key');
  key('keyup', 'KeyS');
  first.axes[0] = 0;
  press(first, 12);
  press(first, 15);
  frame('the d-pad, up and right');
  press(first, 12, 0);
  press(first, 15, 0);
  press(first, 13);
  frame('the d-pad down ducks as well');
  press(first, 13, 0);
  first.axes[2] = 0.7;
  first.axes[3] = 0.3;
  frame('the right stick');
  first.axes[2] = 0;
  first.axes[3] = 0;
  press(first, 0);
  press(first, 3);
  frame('A and Y', { take: ['interact'] });
  frame('held');
  press(first, 0, 0);
  press(first, 3, 0);
  press(first, 2);
  press(first, 9);
  frame('X and Start', { take: ['chip'] });
  press(first, 2, 0);
  press(first, 9, 0);
  frame('nothing on it');

  // Zooming: a key, a tap, a trigger, and both at once.
  key('keydown', 'Equal');
  frame('+ down');
  frame('+ held');
  key('keyup', 'Equal');
  frame('+ up');
  key('keydown', 'Minus');
  key('keyup', 'Minus');
  frame('- tapped');
  frame('its step');
  press(first, 7, 0.03, false);
  frame('the trigger inside its dead zone');
  press(first, 7, 0.4, false);
  frame('a light pull, not yet held');
  press(first, 7, 0.8, true);
  frame('pulled');
  key('keydown', 'Equal');
  frame('the trigger and + together');
  press(first, 7, 0);
  frame('the + alone', { noZoom: true });
  frame('asked again after a frame nobody asked');
  key('keyup', 'Equal');
  press(first, 6, 1);
  frame('out');
  press(first, 6, 0);
  frame('done');

  // A second controller takes over, as it always has, and goes again.
  const second = r.plug(1);
  second.axes[0] = -1;
  first.axes[0] = 1;
  frame('a second controller');
  r.unplug(1);
  frame('it is unplugged');
  r.unplug(0, false);
  frame('the first goes without a word');
  const back = r.plug(2, false);
  back.axes[1] = 1;
  frame('one turns up without a word');
  r.unplug(2);
  frame('no controller');

  // A mouse.
  pointer('mouse', 0, 120, 340);
  mouse('mousedown', 0);
  frame('a click goes down');
  mouse('mouseup', 0);
  frame('and up: nobody used it');
  frame('the frame after');
  pointer('mouse', 0, 50, 60, 'BUTTON');
  mouse('mousedown', 0);
  mouse('mouseup', 0);
  frame('a whole click inside a frame', { take: ['pointer'] });
  frame('which was used');
  pointer('mouse', 2, 10, 20);
  mouse('mousedown', 2);
  frame('the right button');
  mouse('mouseup', 2);
  frame('up');
  r.send('pointermove', { pointerType: 'mouse', movementX: 1, movementY: 0 });
  key('keydown', 'KeyW');
  frame('a key, and the mouse did not really move');
  r.send('pointermove', { pointerType: 'mouse', movementX: 3, movementY: -2 });
  frame('the mouse moves');
  key('keyup', 'KeyW');
  r.send('pointermove', { pointerType: 'touch', movementX: 30, movementY: 20 });
  frame('a finger dragging is no mouse');

  // Looking round with the mouse.
  r.look(true);
  pointer('mouse', 0, 700, 90);
  mouse('mousedown', 0);
  mouse('mouseup', 0);
  frame('a click while she looks is on the middle');
  frame('nobody used it: she wants the pointer');
  pointer('mouse', 0, 700, 90);
  frame('another, used', { take: ['any'] });
  frame('so the pointer stays away');
  r.escapeIsTheBrowsers(true);
  key('keydown', 'Escape');
  key('keyup', 'Escape');
  frame("Escape that was the browser's");
  r.escapeIsTheBrowsers(false);
  r.look(false);
  key('keydown', 'Escape');
  key('keyup', 'Escape');
  frame('Escape that is hers');

  // A finger, and the mouse events a browser sends after it.
  pointer('touch', 0, 300, 400);
  mouse('mousedown', 0);
  mouse('mouseup', 0);
  frame('a tap');
  pointer('pen', 0, 310, 410);
  mouse('mousedown', 2);
  frame('a pen');
  mouse('mouseup', 2);
  pointer('mouse', 2, 0, 0);
  mouse('mousedown', 2);
  frame('then a real right button, held');
  frame('still held');

  // The Rail Race takes the right button's menu away, and gives it back.
  r.send('contextmenu');
  input.setMouseCaptureActive(true);
  r.send('contextmenu');
  frame('on the ride');
  input.setMouseCaptureActive(false);
  r.send('contextmenu');
  frame('off it, and the held button with it');
  mouse('mouseup', 2);

  // Buttons on the screen.
  input.pressVirtual('jump');
  frame('the hop button, pressed');
  frame('its second frame');
  frame('over');
  input.holdVirtual('jump', true);
  frame('held by a thumb');
  frame('still');
  input.holdVirtual('jump', false);
  frame('let go');
  input.holdVirtual('jump', true);
  input.holdVirtual('jump', false);
  frame('a thumb quicker than a frame');
  frame('once only');
  input.holdVirtual('jump', true);
  input.clearVirtualHolds();
  frame('put away with a thumb on it');
  input.pressVirtual('menu');
  input.pressVirtual('photo');
  frame('pause and the shutter');
  frame('their second frame');
  frame('over too');

  // Tap-to-move's side of it.
  frame('walked by a tap', { nav: [0.6, 0.8] });
  frame('further than one', { nav: [3, 4] });
  key('keydown', 'KeyA');
  frame('her hands win', { nav: [0.6, 0.8] });
  input.holdMovement(true);
  frame('a walk the game is making: her hands move nothing', { nav: [0, 1] });
  input.holdMovement(false);
  frame('and again they do', { nav: [0, 1] });
  key('keyup', 'KeyA');
  input.setNavigationSprint(true);
  frame('run there', { nav: [1, 0] });
  frame('run there, under a menu', { nav: [1, 0], gate: 'silence' });
  input.setNavigationSprint(false);
  input.hopForNavigation();
  frame('a hop asked for');
  frame('and had');

  // A menu has the controls; a moment has her.
  key('keydown', 'KeyW');
  key('keydown', 'Space');
  key('keydown', 'KeyE');
  key('keydown', 'KeyF');
  key('keydown', 'KeyJ');
  key('keydown', 'Equal');
  frame('everything at once, and a menu has it', { gate: 'silence', take: ['chip', 'interact'] });
  frame('the next frame, hers');
  for (const code of ['KeyW', 'Space', 'KeyE', 'KeyF', 'KeyJ', 'Equal']) key('keyup', code);
  frame('up');
  key('keydown', 'KeyW');
  key('keydown', 'Space');
  key('keydown', 'KeyE');
  key('keydown', 'Digit1');
  pointer('mouse', 0, 5, 6);
  frame('everything at once, swallowed', { gate: 'swallow', take: ['interact'] });
  frame('the next frame');
  for (const code of ['KeyW', 'Space', 'KeyE', 'Digit1']) key('keyup', code);

  // The window loses her.
  key('keydown', 'KeyD');
  key('keydown', 'Escape');
  key('keyup', 'Escape');
  pointer('mouse', 2, 0, 0);
  mouse('mousedown', 2);
  input.holdVirtual('jump', true);
  frame('walking, ducking and climbing');
  key('keydown', 'KeyI');
  key('keyup', 'KeyI');
  r.send('blur');
  frame('the window is left');
  frame('and stays left');

  // Stopped listening.
  input.detach(r.target as unknown as Window);
  key('keydown', 'KeyW');
  pointer('mouse', 0, 1, 2);
  mouse('mousedown', 0);
  frame('nobody is listening');
}

/** A tablet: nothing says "E" until a key is pressed. */
function onATouchScreen(r: Rig): void {
  const { frame, key, pointer, mouse } = r;
  frame('nothing yet');
  key('keydown', 'KeyE');
  frame('a key', { take: ['interact'] });
  key('keyup', 'KeyE');
  pointer('touch', 0, 40, 50);
  mouse('mousedown', 0);
  mouse('mouseup', 0);
  frame('a finger');
  const pad = r.plug(0, false);
  press(pad, 0);
  frame('a controller button');
  press(pad, 0, 0);
  pointer('mouse', 0, 1, 2);
  mouse('mousedown', 0);
  frame('a mouse');
  key('keydown', 'KeyW');
  frame('a key again');
}

/** The same small generator everywhere: the frames must be the same frames on both sides. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STICKS = [0, 0, 0, 0.1, 0.2, 0.22, 0.25, 0.5, -0.5, 0.71, -0.71, 1, -1];
const PULLS = [0, 0, 0.03, 0.06, 0.3, 0.5, 0.51, 0.8, 1];

/** Every event and every call, in no sensible order: what no script by hand would think to try. */
function atRandom(r: Rig, seed: number, frames: number): void {
  const { input, frame, key, pointer, mouse, pads } = r;
  const random = seeded(seed);
  const chance = (p: number): boolean => random() < p;
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const down = new Set<string>();

  for (let i = 0; i < frames; i += 1) {
    const events = Math.floor(random() * 4);
    for (let e = 0; e < events; e += 1) {
      const roll = random();
      if (roll < 0.28) {
        const code = pick(CODES);
        const extra: Record<string, unknown> = {};
        if (chance(0.04)) extra[pick(['metaKey', 'ctrlKey', 'altKey'])] = true;
        if (chance(0.04)) extra['repeat'] = true;
        if (chance(0.05)) extra['target'] = pick([{ tagName: 'INPUT' }, { tagName: 'SELECT' }, { tagName: 'BUTTON' }, { isContentEditable: true }]);
        key('keydown', code, extra);
        down.add(code);
      } else if (roll < 0.52) {
        const code = down.size > 0 && chance(0.85) ? pick([...down]) : pick(CODES);
        key('keyup', code);
        down.delete(code);
      } else if (roll < 0.62) {
        const pad = pick(pads);
        if (pad) pad.axes[Math.floor(random() * 4)] = chance(0.2) ? random() * 2 - 1 : pick(STICKS);
      } else if (roll < 0.72) {
        const pad = pick(pads);
        if (pad) {
          const value = pick(PULLS);
          press(pad, Math.floor(random() * 17), value, chance(0.1) ? chance(0.5) : value > 0.5);
        }
      } else if (roll < 0.75) {
        const index = Math.floor(random() * 3);
        if (pads[index]) {
          if (chance(0.3)) pads[index].connected = false;
          else r.unplug(index, chance(0.6));
        } else r.plug(index, chance(0.6));
      } else if (roll < 0.81) {
        pointer(pick(['mouse', 'mouse', 'mouse', 'touch', 'touch', 'pen']), pick([0, 0, 2]), Math.floor(random() * 800), Math.floor(random() * 600), pick(['CANVAS', 'BUTTON', 'DIV']));
      } else if (roll < 0.87) mouse('mousedown', pick([0, 0, 1, 2]));
      else if (roll < 0.92) mouse('mouseup', pick([0, 0, 1, 2]));
      else if (roll < 0.94) r.send('pointermove', { pointerType: pick(['mouse', 'mouse', 'touch']), movementX: pick([0, 1, -1, 2, 5]), movementY: pick([0, 0, 1, -3]) });
      else if (roll < 0.95) {
        r.send('blur');
        down.clear();
      } else if (roll < 0.96) r.send('contextmenu');
      else if (roll < 0.97) input.setMouseCaptureActive(chance(0.5));
      else if (roll < 0.985) r.look(chance(0.5));
      else r.escapeIsTheBrowsers(chance(0.5));
    }

    if (chance(0.06)) input.pressVirtual(pick(FREE_ACTIONS));
    if (chance(0.06)) input.holdVirtual(pick(FREE_ACTIONS), chance(0.5));
    if (chance(0.01)) input.clearVirtualHolds();
    if (chance(0.03)) input.hopForNavigation();
    if (chance(0.03)) input.setNavigationSprint(chance(0.5));
    if (chance(0.03)) input.holdMovement(chance(0.4));

    const ask: FrameAsk = {};
    if (chance(0.08)) ask.claim = pick([null, null, SAUCES, ARROWS]);
    if (chance(0.06)) ask.gate = 'silence';
    else if (chance(0.03)) ask.gate = 'swallow';
    if (chance(0.15)) ask.nav = [pick(STICKS) * 2, pick(STICKS) * 2];
    if (chance(0.05)) ask.noZoom = true;
    if (chance(0.3)) ask.dt = pick([1 / 120, 1 / 30, 0.1]);
    const take: Take[] = [];
    if (chance(0.5)) take.push('chip');
    if (chance(0.7)) take.push('interact');
    if (chance(0.15)) take.push('pointer');
    if (chance(0.05)) take.push('any');
    if (take.length > 0) ask.take = take;
    frame(String(i), ask);
  }
}

const RANDOM_FRAMES = 6000;
const RANDOM_SEEDS = [20270101, 7];
const CHUNK = 100;

interface Transcript {
  byHand: string[];
  onATouchScreen: string[];
  /** One digest for every hundred frames of each seed. */
  atRandom: string[];
}

function run(play: (r: Rig) => void, touchScreen = false): string[] {
  const r = rig(touchScreen);
  try {
    play(r);
    return r.lines;
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const WRITTEN = new URL('./no-argument-transcript.json', import.meta.url);

describe('new InputSystem() with no arguments', () => {
  it('answers a script of keys, pads, a mouse, fingers and the game as it always did', async () => {
    const random = RANDOM_SEEDS.flatMap((seed) => run((r) => atRandom(r, seed, RANDOM_FRAMES)));
    const now: Transcript = {
      byHand: run(byHand),
      onATouchScreen: run(onATouchScreen, true),
      atRandom: [],
    };
    for (let at = 0; at < random.length; at += CHUNK) {
      now.atRandom.push(createHash('sha256').update(random.slice(at, at + CHUNK).join('\n')).digest('hex'));
    }

    // Both only for whoever is looking into a difference, or has changed how one player's controls behave on purpose.
    const fs = (await import('node:fs')) as unknown as { writeFileSync(path: URL | string, text: string): void };
    const dump = process.env['LGP_INPUT_TRANSCRIPT_DUMP'];
    if (dump) fs.writeFileSync(dump, [...now.byHand, ...now.onATouchScreen, ...random].join('\n') + '\n');
    if (process.env['LGP_INPUT_TRANSCRIPT_WRITE'] === 'yes') fs.writeFileSync(WRITTEN, JSON.stringify(now, null, 1) + '\n');

    const then = JSON.parse(readFileSync(WRITTEN, 'utf8')) as Transcript;
    // It is measuring something: the script is long, and a frame in it is not all noughts.
    expect(now.byHand.length).toBeGreaterThan(100);
    expect(now.atRandom.length).toBe((RANDOM_SEEDS.length * RANDOM_FRAMES) / CHUNK);
    expect(new Set(now.atRandom).size).toBe(now.atRandom.length);

    expect(now.byHand.length).toBe(then.byHand.length);
    for (let i = 0; i < then.byHand.length; i += 1) expect(now.byHand[i], `by hand, frame ${i}`).toBe(then.byHand[i]);
    expect(now.onATouchScreen).toEqual(then.onATouchScreen);
    const differ = now.atRandom.flatMap((digest, i) => (digest === then.atRandom[i] ? [] : [`frames ${(i % (RANDOM_FRAMES / CHUNK)) * CHUNK}.. of seed ${RANDOM_SEEDS[Math.floor(i / (RANDOM_FRAMES / CHUNK))]}`]));
    expect(differ, 'hundreds of random frames that no longer answer as they did').toEqual([]);
    expect(now.atRandom.length).toBe(then.atRandom.length);
  });
});
