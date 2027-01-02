import { iconSvg, type IconName } from '../core/icons';
import { isTouchDevice } from '../core/device';
import type { PlayerControls, VirtualButtons } from '../core/input';
import { markParkPress } from '../core/input/parkPress';
import { setDataFlag } from './dataFlag';
import { catalogueThing, thingIcon } from './thingIcon';

/** The jet pack in the catalogue — the hop button's picture once she can fly. */
const JETPACK_ID = 'gear.jetpack';

/** Room for the longest line of words said at the foot of the screen, CSS px. */
const WIDEST_WORDS = 520;

/** The part of the page the hop button is in the corner of: its right and bottom edges, and how wide it is, CSS px. */
export interface ControlsExtent {
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
}

const _window = { right: 0, bottom: 0, width: 0 };
/** The whole window: where the button is with one player. */
export function windowExtent(): ControlsExtent {
  _window.right = _window.width = window.innerWidth;
  _window.bottom = window.innerHeight;
  return _window;
}

/**
 * The on-screen **hop** button in the bottom-right corner — and, once there is
 * a jet pack on her back and she is outdoors, the fly button too. It is the
 * same button, because it is the same key on a keyboard and the same button on
 * a gamepad: {@link Player}'s "THE JET PACK" comment has the whole scheme —
 * tap to hop, hold past a beat to climb, let go for gravity to take over.
 * {@link setJetpackAvailable} just re-skins it once that becomes true, so a
 * touch player sees the same promotion a keyboard player gets from `Player`'s
 * own doc comment on `jump` — there is a second thing this button can now do.
 *
 * ## Why this is not called `TouchControls` any more
 *
 * It was, and it was only ever built on a touch screen. A mouse has nothing else
 * to press either, so the buttons show for a finger, and while a mouse is what
 * she is using (`PlayerControls.mouseInUse`); a keyboard and a controller have
 * their own. There is no thumbstick: walking is a tap on the park itself.
 *
 * ## Why it is a *held* virtual button, not a tapped one
 *
 * {@link VirtualButtons.pressVirtual} is a two-frame pulse — right for a plain
 * hop, wrong for a control that must now tell a hold from a tap. So this wires
 * through {@link VirtualButtons.holdVirtual} instead, latched for exactly as long
 * as the thumb is down, the same way a real key or gamepad button already
 * reports `isDown` for as long as it is physically held. `Player` reads
 * `isDown('jump')` every frame regardless of which device produced it; this is
 * what makes a touch hold and a keyboard hold indistinguishable to it.
 */
export class ScreenControls {
  private readonly root: HTMLElement;
  private readonly buttons: HTMLElement[] = [];
  private readonly hop: HTMLButtonElement;
  private readonly hopGlyph: HTMLElement | null;
  private readonly hopLabel: HTMLElement;
  /**
   * **The way out, top right**: the park's round ✕, over everything she is on
   * or watching ({@link setLeave}), whatever it is and whatever she plays with
   * (Jim, 29 Dec 2026: *"just an 'x' is used elsewhere and that is fine without
   * any special cases"*). It presses `cancel`, as Escape and B do, and what is
   * on reads that one press.
   */
  private readonly leave: HTMLButtonElement;
  /** Top right, for a mouse in the park: pause, and carry on. It presses `menu`, as Escape does. */
  private readonly pause: HTMLButtonElement;
  /**
   * **What the pause button does where `menu` means something else** (two
   * players, player one in a curtain game, where it is her way out:
   * `game/stalls/booths.ts`). True: it has paused or carried on, and no
   * `menu` is pressed. Null with one player: the button presses `menu`.
   */
  pauseInstead: (() => boolean) | null = null;
  private readonly look = label('');
  private lookShows: 'start' | 'free' | null = null;
  private pauseShows: 'none' | 'pause' | 'play' = 'none';

  private jetpackAvailable = false;
  private parachuteAvailable = false;

  private readonly input: PlayerControls & VirtualButtons;
  private readonly touch = isTouchDevice();
  /**
   * Whether a finger on her part of the glass is hers. False for a child who
   * plays with a controller or the keyboard beside one who has the glass
   * (`game/session/deviceSplit.ts`): she gets no buttons to press there.
   */
  fingers = true;
  /**
   * With two players a finger gets a pause button too, in each child's own
   * corner. One player with a finger has none, as ever.
   */
  fingersPause = false;
  private pauseAllowed = false;
  /**
   * **With two players her pause is on the screen whatever she plays with**,
   * in her own corner, and says her own button for it (O, RB) where she has
   * one: it is the only pause that is not also a way out, so she has to be
   * told it. Null with one player. The answer replaces what {@link setPause}
   * is told: `null` for no button, else whether the park is stopped.
   */
  pauseForAll: (() => boolean | null) | null = null;

  /** What the button is in the corner of ({@link hopTakes}, {@link footTaken}). */
  private extent: () => ControlsExtent;

  /**
   * The hop button goes in `container`. The way out, the pause and the look
   * hint go in `shared`: the same place with one player; with two they stay
   * the whole screen's, or are left out altogether (`null`) for a child who
   * is not the one they act on. `extent` is the part of the page `container`
   * covers: the window, unless it is one player's half (`game/hud/PlayerHalves.ts`).
   */
  constructor(container: HTMLElement, input: PlayerControls & VirtualButtons, shared: HTMLElement | null = container, extent: () => ControlsExtent = windowExtent) {
    this.input = input;
    this.extent = extent;
    this.root = document.createElement('div');
    this.root.className = 'screen-controls';

    // Held, not tapped, so it can also carry the jet pack's hold-to-fly: see
    // the class doc comment.
    this.hop = this.button('screen-btn screen-btn--hop', 'hop', 'Hop', 'jump');
    this.hopGlyph = this.hop.querySelector<HTMLElement>('.screen-glyph');
    this.hopLabel = label('hop');
    this.hop.append(this.hopLabel);
    this.root.append(this.hop);

    this.leave = this.button('screen-btn shop-close leave-x', '✕', 'Leave', 'cancel');
    this.pause = this.button('screen-btn park-pause', 'pause', 'Pause', 'menu');
    markParkPress(this.pause);
    this.look.className = 'look-hint';
    for (const button of [this.leave, this.pause, this.look]) {
      button.hidden = true;
      shared?.append(button);
    }

    container.append(this.root);
  }

  /**
   * Moves the hop button into `container`, which covers `extent` of the page:
   * into player one's own half when a second child joins, and the mouse's
   * look-around hint with it. The way out and the pause stay where they are.
   */
  moveHop(container: HTMLElement, extent: () => ControlsExtent): void {
    container.append(this.root);
    // The mouse is hers, so its look-around hint is too: at the foot of her own half, not over the line between two.
    if (this.look.parentElement) container.append(this.look);
    this.extent = extent;
    this.hopMeasuredFor = '';
  }

  /** Whether there is anything to leave: a ride, the fireworks, or a game behind the curtain. */
  setLeave(shown: boolean): void {
    // Called every frame (`Game.updateHud`): written only when it changes.
    if (shown !== this.leave.hidden) return;
    this.leave.hidden = !shown;
    if (!shown) delete this.leave.dataset.pressed;
  }

  /** `null` where the park cannot be paused; else whether it is. For a mouse; and for a finger with two players ({@link fingersPause}). */
  setPause(paused: boolean | null): void {
    this.pauseAllowed = paused !== null;
    if (this.pauseForAll) paused = this.pauseForAll();
    const hers = this.pauseForAll !== null || this.input.mouseInUse || (this.fingersPause && this.touch && this.fingers);
    const shows = paused === null || !hers ? 'none' : paused ? 'play' : 'pause';
    if (shows === this.pauseShows) return;
    this.pauseShows = shows;
    this.pause.hidden = shows === 'none';
    if (shows === 'none') return;
    this.pause.setAttribute('aria-label', shows === 'play' ? 'Carry on' : 'Pause');
    const glyph = this.pause.querySelector<HTMLElement>('.screen-glyph');
    if (glyph) glyph.innerHTML = iconSvg(shows === 'play' ? 'right' : 'pause');
  }

  /** Her own key and pad button for the pause, on the button: shown by her device, and not at all for a mouse or a finger (`ui/useKey.ts`). */
  namePauseKeys(key: string, pad: string): void {
    if (this.pause.querySelector('.use-key')) return;
    this.pause.insertAdjacentHTML('beforeend', `<kbd class="use-key park-pause__key"><span class="use-key__kb">${key}</span><span class="use-key__pad use-key__pad--start" aria-hidden="true">${pad}</span></kbd>`);
  }

  /** Whether the park may be paused or carried on just now, as {@link setPause} was last told. */
  get pausable(): boolean {
    return this.pauseAllowed;
  }

  /** On a ride with a view, for a mouse: click to look round it, or click to have the pointer back. */
  setLookHint(hint: 'start' | 'free' | null): void {
    const shows = this.input.mouseInUse ? hint : null;
    if (shows === this.lookShows) return;
    this.lookShows = shows;
    this.look.hidden = shows === null;
    if (shows) this.look.textContent = shows === 'start' ? 'Click, then move the mouse to look around!' : 'Click to get your pointer back';
  }

  /** Is she using something that needs buttons on the screen? A finger or a mouse; never keys or a controller. */
  get shown(): boolean {
    return (this.touch && this.fingers) || this.input.mouseInUse;
  }

  /** Is `target` the button that is held to work it (`PointerControlsOptions.holds`)? */
  isHeldButton(target: EventTarget | null): boolean {
    return target instanceof Node && this.hop.contains(target);
  }

  private hopMeasuredFor = '';
  private hopTook = 0;
  private hopTop = 0;
  /** Is the hop button there to press ({@link setVisible})? */
  private up = false;

  /** How much of the right side of its part of the screen the hop button takes, CSS px, or 0 while it is not shown: measured again only when that part changes. */
  get hopTakes(): number {
    if (!this.shown) return 0;
    const { right, bottom } = this.extent();
    const now = `${right}x${bottom}`;
    if (now !== this.hopMeasuredFor || this.hopTook === 0) {
      const box = this.hop.getBoundingClientRect();
      this.hopTook = box.width === 0 ? 0 : right - box.left;
      this.hopTop = box.width === 0 ? 0 : bottom - box.top;
      this.hopMeasuredFor = now;
    }
    return this.hopTook;
  }

  /** How much of the foot of the screen the hop button takes, CSS px, where the window is too narrow for a line of words beside it; else 0. */
  get footTaken(): number {
    return this.up && this.hopTakes > 0 && this.extent().width - 2 * this.hopTakes < WIDEST_WORDS ? this.hopTop : 0;
  }

  /**
   * Whether a jet pack is worn and there is room here to fly — the exact fact
   * `Player.canFlyHere` answers. Re-skins the hop button to say so; does not
   * change what it is bound to; it was always `jump`.
   */
  setJetpackAvailable(available: boolean): void {
    if (available === this.jetpackAvailable) return;
    this.jetpackAvailable = available;
    this.reskin();
  }

  /**
   * Whether she is up in the hot air balloon and may jump out of it — the
   * exact fact `BalloonRide.canJumpOut` answers. Re-skins the hop button into
   * a parachute (Jim, 21 Dec 2026); still bound to `jump`, as it always was.
   */
  setParachuteAvailable(available: boolean): void {
    if (available === this.parachuteAvailable) return;
    this.parachuteAvailable = available;
    this.reskin();
  }

  /** The hop button's face: a parachute up in the balloon, a rocket with a jet pack on, else a hop. */
  private reskin(): void {
    const parachute = this.parachuteAvailable;
    const jetpack = !parachute && this.jetpackAvailable;
    this.hop.classList.toggle('screen-btn--jetpack', jetpack);
    this.hop.classList.toggle('screen-btn--parachute', parachute);
    this.hop.setAttribute('aria-label', parachute ? 'Jump out' : jetpack ? 'Hop, or hold to fly' : 'Hop');
    if (this.hopGlyph) {
      // The jet pack she is wearing, as the shop sells it (`ui/thingIcon.ts`).
      if (jetpack) this.hopGlyph.replaceChildren(thingIcon(catalogueThing(JETPACK_ID), 'rocket'));
      else this.hopGlyph.innerHTML = iconSvg(parachute ? 'parachute' : 'hop');
    }
    this.hopLabel.textContent = parachute ? 'jump out!' : jetpack ? 'hold to fly' : 'hop';
  }

  /** Fades the whole cluster in or out — used to hide it while a ride is on. */
  setVisible(allowed: boolean): void {
    const visible = allowed && this.shown;
    this.up = visible;
    // Called every frame (`Game.updateHud`): written only when it changes.
    setDataFlag(this.root, 'hidden', visible ? 'false' : 'true');
    // A cluster that fades out under a finger never delivers the `pointerup`.
    if (!visible) this.input.clearVirtualHolds();
  }

  dispose(): void {
    this.input.clearVirtualHolds();
    this.leave.remove();
    this.pause.remove();
    this.look.remove();
    for (const button of this.buttons) button.replaceWith(button.cloneNode(true));
    this.root.remove();
  }

  /**
   * `jump` is latched for as long as the button is down (the hop button); the
   * others are one press.
   *
   * `glyph` is one of the game's drawings, or the plain text ✕ — a flat mark every font draws the same.
   */
  private button(className: string, glyph: IconName | '✕', ariaLabel: string, action: 'jump' | 'cancel' | 'menu'): HTMLButtonElement {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = className;
    element.setAttribute('aria-label', ariaLabel);

    const face = document.createElement('span');
    face.className = 'screen-glyph';
    if (glyph === '✕') face.textContent = glyph;
    else face.innerHTML = iconSvg(glyph);
    element.append(face);

    // pointerdown, not click: a game button must answer on the way down, and
    // `click` on iOS waits to see whether a double-tap is coming. It is also
    // the only event that gives a *mouse* a press-and-hold at all, which is
    // what lets this button's hold-to-fly work at all on a touchpad.
    element.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      // Stops the press also counting as a tap on the park behind the button.
      event.stopPropagation();
      if (action === 'jump') this.input.holdVirtual(action, true);
      else if (action !== 'menu' || !this.pauseInstead?.()) this.input.pressVirtual(action);
      element.dataset.pressed = 'true';
    });
    const release = (): void => {
      delete element.dataset.pressed;
      if (action === 'jump') this.input.holdVirtual('jump', false);
    };
    element.addEventListener('pointerup', release);
    element.addEventListener('pointercancel', release);
    // `pointerleave` matters far more with a mouse than with a thumb: dragging
    // off the button is how somebody lets go of it without releasing the
    // mouse, and a hold that survived that would be a stuck throttle.
    element.addEventListener('pointerleave', release);
    element.addEventListener('contextmenu', (event) => event.preventDefault());

    this.buttons.push(element);
    return element;
  }
}

function label(text: string): HTMLElement {
  const element = document.createElement('span');
  element.className = 'screen-label';
  element.textContent = text;
  return element;
}
