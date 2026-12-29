import { iconSvg, type IconName } from '../core/icons';
import { isTouchDevice } from '../core/device';
import type { InputSystem } from '../core/input';
import { setDataFlag } from './dataFlag';
import { catalogueThing, thingIcon } from './thingIcon';

/** The jet pack in the catalogue — the hop button's picture once she can fly. */
const JETPACK_ID = 'gear.jetpack';

/** What the button that ends a ride says, unless the attraction has words of its own (`endLabel`). */
const END_RIDE = 'End ride';

/** Room for the longest line of words said at the foot of the screen, CSS px. */
const WIDEST_WORDS = 520;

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
 * she is using (`InputSystem.mouseInUse`); a keyboard and a controller have
 * their own. There is no thumbstick: walking is a tap on the park itself.
 *
 * ## Why it is a *held* virtual button, not a tapped one
 *
 * {@link InputSystem.pressVirtual} is a two-frame pulse — right for a plain
 * hop, wrong for a control that must now tell a hold from a tap. So this wires
 * through {@link InputSystem.holdVirtual} instead, latched for exactly as long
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
   * Top right, for a finger or a mouse, while she is on a ride that can be
   * left ({@link setRideEnd}): "End ride". Escape and B do it too. It
   * presses `cancel`, so it is the same press as Escape and B, and `Game.tick`
   * is the one reader that ends the ride (Jim, 17 Dec 2026: "on mobile there
   * should be an end ride button in the top-right").
   */
  private readonly rideEnd: HTMLButtonElement;
  private readonly rideEndWords = label(END_RIDE);
  private rideEndShows: string | null = null;
  /** Top right, for a mouse in the park: pause, and carry on. It presses `menu`, as Escape does. */
  private readonly pause: HTMLButtonElement;
  private readonly look = label('');
  private lookShows: 'start' | 'free' | null = null;
  private pauseShows: 'none' | 'pause' | 'play' = 'none';

  private jetpackAvailable = false;
  private parachuteAvailable = false;

  private readonly input: InputSystem;
  private readonly touch = isTouchDevice();

  constructor(container: HTMLElement, input: InputSystem) {
    this.input = input;
    this.root = document.createElement('div');
    this.root.className = 'screen-controls';

    // Held, not tapped, so it can also carry the jet pack's hold-to-fly: see
    // the class doc comment.
    this.hop = this.button('screen-btn screen-btn--hop', 'hop', 'Hop', 'jump');
    this.hopGlyph = this.hop.querySelector<HTMLElement>('.screen-glyph');
    this.hopLabel = label('hop');
    this.hop.append(this.hopLabel);
    this.root.append(this.hop);

    this.rideEnd = this.button('screen-btn ride-end', '✕', END_RIDE, 'cancel');
    this.rideEnd.append(this.rideEndWords);
    this.pause = this.button('screen-btn park-pause', 'pause', 'Pause', 'menu');
    this.look.className = 'look-hint';
    for (const button of [this.rideEnd, this.pause, this.look]) {
      button.hidden = true;
      container.append(button);
    }

    container.append(this.root);
  }

  /**
   * The ride she is on and can leave (`Game.endableRide`), or none; or a game
   * behind the curtain. In those a finger gets no button: Jim took it away
   * (each ends by itself), and only a mouse was left with no way out.
   * What it says is the attraction's own `endLabel`, seen and spoken alike.
   */
  setRideEnd(ride: { readonly endLabel?: string } | null, inGame: boolean): void {
    const visible = (ride !== null && this.shown) || (inGame && this.input.mouseInUse);
    const shows = visible ? (ride?.endLabel ?? END_RIDE) : null;
    // Called every frame (`Game.updateHud`): written only when it changes.
    if (shows === this.rideEndShows) return;
    this.rideEndShows = shows;
    this.rideEnd.hidden = shows === null;
    if (shows === null) {
      delete this.rideEnd.dataset.pressed;
      return;
    }
    this.rideEnd.setAttribute('aria-label', shows);
    this.rideEndWords.textContent = shows;
  }

  /** `null` where the park cannot be paused; else whether it is. Mouse only. */
  setPause(paused: boolean | null): void {
    const shows = paused === null || !this.input.mouseInUse ? 'none' : paused ? 'play' : 'pause';
    if (shows === this.pauseShows) return;
    this.pauseShows = shows;
    this.pause.hidden = shows === 'none';
    if (shows === 'none') return;
    this.pause.setAttribute('aria-label', shows === 'play' ? 'Carry on' : 'Pause');
    const glyph = this.pause.querySelector<HTMLElement>('.screen-glyph');
    if (glyph) glyph.innerHTML = iconSvg(shows === 'play' ? 'right' : 'pause');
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
    return this.touch || this.input.mouseInUse;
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

  /** How much of the screen's right side the hop button takes, CSS px, or 0 while it is not shown: measured again only when the window changes. */
  get hopTakes(): number {
    if (!this.shown) return 0;
    const now = `${window.innerWidth}x${window.innerHeight}`;
    if (now !== this.hopMeasuredFor || this.hopTook === 0) {
      const box = this.hop.getBoundingClientRect();
      this.hopTook = box.width === 0 ? 0 : window.innerWidth - box.left;
      this.hopTop = box.width === 0 ? 0 : window.innerHeight - box.top;
      this.hopMeasuredFor = now;
    }
    return this.hopTook;
  }

  /** How much of the foot of the screen the hop button takes, CSS px, where the window is too narrow for a line of words beside it; else 0. */
  get footTaken(): number {
    return this.up && this.hopTakes > 0 && window.innerWidth - 2 * this.hopTakes < WIDEST_WORDS ? this.hopTop : 0;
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
    this.rideEnd.remove();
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
      else this.input.pressVirtual(action);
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
