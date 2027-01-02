import './playSetup.css';
import { iconSvg, type IconName } from '../core/icons';
import type { InputDevices } from '../core/input/devices/InputDevices';
import { isButtonPressed } from '../core/input/devices/GamepadHub';
import { screens } from '../core/input/Screens';
import { boardHop, boardMove, boardWithPresent, openBoard, Pushes, samePresent, tokensOf, type Board, type Token } from '../game/setup/deviceBoard';
import { Presence } from '../game/setup/devicesPresent';
import { sharedTouch, type Device, type PlaySetup, type Seat } from '../game/setup/playSetup';
import { iconLabel } from './Hud';

/**
 * **"Who has what?"**: two players, and a picture of each thing there is to
 * play with under the player who has it.
 *
 * Jim, 1 January 2027: after the one or two player start, *"users can be
 * assigned to keyboard, mouse, or controller"*; *"Mouse always controls
 * player one, but we should make it possible for keyboard to control player
 * 2."* It opens already given out the way he said (`twoPlayerDefault`), so
 * most families only press Go.
 *
 * ## How a child changes it
 *
 * **With the thing itself.** Player one is on the left and player two on the
 * right, as their halves of the park will be. Push a controller's stick or
 * d-pad left or right and that controller's picture goes to that side; the
 * left and right arrows (or A and D) do the same for the keyboard. Any press
 * makes the thing's picture jump, so she can see which one is hers. Nobody
 * has to find a controller's number.
 *
 * **Or by pressing its picture**: a finger, the mouse, or up and down to it
 * and then the use button, A or Space. It goes to the other player.
 *
 * The mouse and the touch screen are player one's and do not move. A move
 * that would leave a player with nothing brings something back the other way,
 * or does not happen (`moveDevice`), so Go is there whenever there are
 * pictures at all. A thing that cannot move is drawn into its player's card
 * and is not a button.
 *
 * ## A controller waking up
 *
 * A browser shows a page no controller until a button on it is pressed. So
 * the screen watches, every frame: one that appears is given a place at
 * once, and one that drops is taken away (`boardWithPresent`).
 *
 * ## A phone with no controller
 *
 * Two cannot play with one touch screen in the ordinary way, so it asks for a
 * controller, and changes to the pictures the moment one wakes. The other
 * button is a half of the screen each (`sharedTouch`): each child's fingers
 * are then told apart by the half they land in, and the screen stays split.
 */
export interface DeviceScreenHandlers {
  onGo(setup: PlaySetup): void;
  onBack(): void;
}

const PICTURE: Record<Exclude<Device, number>, IconName> = { keyboard: 'keyboard', mouse: 'mouse', touch: 'hand' };
const WORD: Record<Exclude<Device, number>, string> = { keyboard: 'Keys', mouse: 'Mouse', touch: 'Screen' };
/** The standard controller's buttons that work this screen. */
const PAD_A = 0;
const PAD_B = 1;
const DPAD_UP = 12;
const DPAD_DOWN = 13;
const DPAD_LEFT = 14;
const DPAD_RIGHT = 15;
const LEFT_KEYS = ['ArrowLeft', 'KeyA'];
const RIGHT_KEYS = ['ArrowRight', 'KeyD'];
/** How long a picture jumps for when its thing is pressed. */
const JUMP_MS = 320;

export class DeviceScreen {
  private readonly root: HTMLElement;
  private readonly devices: InputDevices;
  private readonly handlers: DeviceScreenHandlers;
  private readonly presence: Presence;
  private readonly pushes = new Pushes();
  /** Up and down, and A and B, of each controller: see {@link hearOtherPads}. */
  private readonly steps = new Pushes();
  private readonly buttons = new Map<number, number>();
  private board: Board;
  /** Controllers that appeared with a button down and have not let go of it yet: see {@link press}. */
  private waking: number[] = [];
  /** What the outline is on: a picture's device, or a button's class. */
  private lit: string;
  private closed = false;
  private frame = 0;
  private readonly leaveScreens: () => void;

  constructor(container: HTMLElement, devices: InputDevices, handlers: DeviceScreenHandlers) {
    this.devices = devices;
    this.handlers = handlers;
    this.presence = new Presence(devices);
    this.board = openBoard(this.presence.read());
    this.lit = this.board.setup ? 'device-go' : this.board.present.touch ? 'device-share' : 'device-back';
    // What is held as the screen opens was for the screen before.
    this.readPushes();
    this.hearOtherPads(false);

    this.root = document.createElement('div');
    this.root.className = 'shop-panel device-screen';
    this.root.dataset.open = 'true';
    container.append(this.root);
    this.leaveScreens = screens.add({
      name: 'devices',
      root: this.root,
      isOpen: () => !this.closed,
      back: () => this.back(),
      // Left and right are each thing's own, read in `tick`; up and down go through the list.
      move: (_dx, dy) => this.step(dy),
      press: () => this.press(),
    });
    this.draw();
    this.frame = requestAnimationFrame(this.tick);
  }

  // ------------------------------------------------------------ each frame

  private readonly tick = (): void => {
    if (this.closed) return;
    this.frame = requestAnimationFrame(this.tick);
    // Let go of: the next press on it is a press.
    this.waking = this.waking.filter((index) => this.devices.gamepads.isHolding(index));
    let board = boardWithPresent(this.board, this.presence.read());
    const pressed: Device[] = [];
    for (const [device, side] of this.readPushes()) {
      if (side !== 0) board = boardMove(board, device, side < 0 ? 0 : 1);
    }
    if (this.devices.keyboard.wentDown.size > 0) pressed.push('keyboard');
    for (const index of this.devices.gamepads.connected) if (this.devices.gamepads.justPressed(index)) pressed.push(index);
    this.show(board);
    for (const device of pressed) this.jump(device);
    this.hearOtherPads();
  };

  /**
   * **Every controller works this screen, not only the last one woken.** The
   * screens before the park hear one controller, the newest (`screenLoop`,
   * `GamepadHub.first`), which is right for one player and would leave the
   * other child here pressing A at nothing. So the rest are read here: up and
   * down, A and B.
   */
  private hearOtherPads(act = true): void {
    const hub = this.devices.gamepads;
    for (const index of hub.connected) {
      const pad = hub.pad(index);
      if (!pad) continue;
      const y = isButtonPressed(pad, DPAD_UP) ? -1 : isButtonPressed(pad, DPAD_DOWN) ? 1 : (pad.axes[1] ?? 0);
      const step = this.steps.read(index, y);
      const now = (isButtonPressed(pad, PAD_A) ? 1 : 0) | (isButtonPressed(pad, PAD_B) ? 2 : 0);
      const went = now & ~(this.buttons.get(index) ?? now);
      this.buttons.set(index, now);
      if (!act || index === hub.firstIndex || this.closed) continue;
      if (step !== 0) this.step(step);
      if (went & 2) this.back();
      else if (went & 1) this.press();
    }
  }

  /**
   * The use button, A or Space, on what is lit. **Not the press that woke a
   * controller up**: a browser shows a controller only once a button on it
   * is down, so the first the screen hears of one is a press, and that press
   * is her joining in, not Go. The same for the first key of a keyboard
   * nobody knew was there.
   */
  private press(): void {
    const now = this.presence.read();
    if (!samePresent(now, this.board.present)) return;
    if (this.waking.some((index) => this.devices.gamepads.isHolding(index))) return;
    this.litElement()?.click();
  }

  /** Which way each thing was pushed since the last frame. */
  private readPushes(): [Device, -1 | 0 | 1][] {
    const keys = this.devices.keyboard.wentDown;
    const keyboard = LEFT_KEYS.some((code) => keys.has(code)) ? -1 : RIGHT_KEYS.some((code) => keys.has(code)) ? 1 : 0;
    const read: [Device, -1 | 0 | 1][] = [['keyboard', keyboard]];
    for (const index of this.devices.gamepads.connected) {
      const pad = this.devices.gamepads.pad(index);
      if (!pad) continue;
      const x = isButtonPressed(pad, DPAD_LEFT) ? -1 : isButtonPressed(pad, DPAD_RIGHT) ? 1 : (pad.axes[0] ?? 0);
      read.push([index, this.pushes.read(index, x)]);
    }
    return read;
  }

  private show(board: Board): void {
    if (board === this.board) return;
    for (const index of this.board.present.pads) {
      if (board.present.pads.includes(index)) continue;
      this.pushes.forget(index);
      this.steps.forget(index);
      this.buttons.delete(index);
    }
    for (const index of board.present.pads) if (!this.board.present.pads.includes(index)) this.waking.push(index);
    const asked = this.board.setup === null;
    this.board = board;
    // From asking for a controller to having one, or back: the outline goes to what is there now.
    if (asked !== (board.setup === null)) this.lit = board.setup ? 'device-go' : board.present.touch ? 'device-share' : 'device-back';
    this.draw();
  }

  // --------------------------------------------------------------- drawing

  private draw(): void {
    const back = button('device-back', `<span class="emoji" aria-hidden="true">${iconSvg('before')}</span>`, () => this.back());
    iconLabel(back, 'Back');
    const title = document.createElement('h2');
    title.className = 'device-title';
    const board = document.createElement('div');
    board.className = 'device-board';

    if (!this.board.setup) {
      title.textContent = 'Two players';
      board.append(back, title, this.asking());
    } else {
      const setup = this.board.setup;
      title.textContent = 'Who has what?';
      const tokens = tokensOf(this.board);
      const seats = document.createElement('div');
      seats.className = 'device-seats';
      seats.append(this.seat(0, tokens), this.seat(1, tokens));
      const hint = document.createElement('p');
      hint.className = 'device-hint';
      hint.innerHTML = `<span>Push</span><span class="emoji" aria-hidden="true">${iconSvg('left')}${iconSvg('right')}</span><span>or press a picture to swap.</span>`;
      const go = button('device-go', `<span class="emoji" aria-hidden="true">${iconSvg('ok')}</span><span>Go!</span>`, () => this.finish(setup));
      board.append(back, title, seats);
      const spare = tokens.filter((token) => token.seat === null);
      if (spare.length > 0) {
        const row = document.createElement('div');
        row.className = 'device-spare';
        row.append(...spare.map((token) => this.token(token)));
        board.append(row);
      }
      // Nothing to swap on this machine: nothing to say about swapping.
      if (tokens.some((token) => !token.fixed)) board.append(hint);
      board.append(go);
    }
    this.root.replaceChildren(board);
    this.light();
  }

  private seat(seat: Seat, tokens: readonly Token[]): HTMLElement {
    const section = document.createElement('section');
    section.className = 'device-seat';
    section.dataset.seat = String(seat);
    const name = document.createElement('h3');
    name.className = 'device-seat-name';
    name.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg('kid')}</span><span>Player ${seat + 1}</span>`;
    const row = document.createElement('div');
    row.className = 'device-tokens';
    row.append(...tokens.filter((token) => token.seat === seat).map((token) => this.token(token)));
    section.append(name, row);
    return section;
  }

  private token(token: Token): HTMLButtonElement {
    const { device } = token;
    const pads = this.board.present.pads;
    const word = typeof device === 'number' ? 'Controller' : WORD[device];
    const picture = iconSvg(typeof device === 'number' ? 'pad' : PICTURE[device]);
    // Which of several controllers: she finds hers by pressing it, and the number is for telling them apart after.
    const number = typeof device === 'number' && pads.length > 1 ? `<span class="device-number">${pads.indexOf(device) + 1}</span>` : '';
    const made = button('device-token', `<span class="device-picture" aria-hidden="true">${picture}${number}</span><span class="device-word">${word}</span>`, () => {
      this.lit = String(device);
      this.show(boardHop(this.board, device));
      this.light();
    });
    made.dataset.device = String(device);
    if (token.fixed) {
      // Hers for good: it says so, and the outline passes it by.
      made.setAttribute('aria-disabled', 'true');
      made.tabIndex = -1;
      iconLabel(made, `${word}: player ${(token.seat ?? 0) + 1}’s`);
    } else {
      iconLabel(made, token.seat === null ? `${word}: nobody’s. Press to give it to player 2` : `${word}: player ${token.seat + 1}’s. Press to give it to player ${2 - token.seat}`);
    }
    return made;
  }

  /** A phone with no controller: ask for one, or a half of the screen each. */
  private asking(): HTMLElement {
    const ask = document.createElement('div');
    ask.className = 'device-ask';
    const picture = document.createElement('span');
    picture.className = 'device-ask-picture';
    picture.setAttribute('aria-hidden', 'true');
    picture.innerHTML = iconSvg('pad');
    const words = document.createElement('p');
    words.className = 'device-ask-words';
    words.textContent = 'Turn on a controller. Then press a button on it.';
    ask.append(picture, words);
    const shared = sharedTouch(this.board.present);
    if (shared) {
      const half = `<span class="device-half">${iconSvg('hand')}</span>`;
      ask.append(button('device-share', `<span class="device-halves" aria-hidden="true">${half}${half}</span><span>Or share the screen: a half each</span>`, () => this.finish(shared)));
    }
    return ask;
  }

  // ------------------------------------------------------------ the outline

  /** Everything the outline can be on, top to bottom. */
  private things(): HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>('button:not([aria-disabled="true"])')];
  }

  private litElement(): HTMLElement | null {
    const things = this.things();
    return things.find((each) => (each.dataset.device ?? each.classList[0]) === this.lit) ?? things.find((each) => each.classList.contains('device-go')) ?? things[0] ?? null;
  }

  private light(): void {
    const lit = this.litElement();
    for (const each of this.things()) {
      if (each === lit) each.dataset.padFocus = 'true';
      else delete each.dataset.padFocus;
    }
    if (lit && document.activeElement !== lit) lit.focus({ preventScroll: true });
  }

  private step(dy: number): void {
    if (dy === 0) return;
    const things = this.things();
    const at = things.indexOf(this.litElement() as HTMLElement);
    const next = things[Math.min(things.length - 1, Math.max(0, at + dy))];
    if (!next) return;
    this.lit = next.dataset.device ?? next.classList[0] ?? '';
    this.light();
  }

  private jump(device: Device): void {
    const picture = this.root.querySelector<HTMLElement>(`.device-token[data-device="${device}"]`);
    if (!picture) return;
    picture.dataset.jump = 'true';
    window.setTimeout(() => delete picture.dataset.jump, JUMP_MS);
  }

  // ---------------------------------------------------------------- leaving

  private finish(setup: PlaySetup): void {
    if (this.closed) return;
    this.dispose();
    this.handlers.onGo(setup);
  }

  private back(): void {
    if (this.closed) return;
    this.dispose();
    this.handlers.onBack();
  }

  dispose(): void {
    this.closed = true;
    cancelAnimationFrame(this.frame);
    this.presence.close();
    this.leaveScreens();
    this.root.remove();
  }
}

function button(className: string, html: string, pressed: () => void): HTMLButtonElement {
  const made = document.createElement('button');
  made.type = 'button';
  made.className = className;
  made.innerHTML = html;
  made.addEventListener('click', pressed);
  return made;
}
