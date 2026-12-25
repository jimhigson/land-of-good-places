import { iconSvg, type IconName } from '../core/icons';
import { isTouchDevice } from '../core/device';
import type { InputSystem } from '../core/input';
import { setDataFlag } from './dataFlag';
import { catalogueThing, thingIcon } from './thingIcon';

/** The jet pack in the catalogue — the hop button's picture once she can fly. */
const JETPACK_ID = 'gear.jetpack';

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
 * It was, and it was only ever built on a touch screen, because the one button
 * it had (hop) has a key on a keyboard and a thumb has nothing else to press. A
 * thumbstick would cover a quarter of a phone screen with plastic, and this game
 * is meant to be looked at; walking is a tap on the park itself.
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
  private readonly hop: HTMLButtonElement | null = null;
  private readonly hopGlyph: HTMLElement | null = null;
  private readonly hopLabel: HTMLElement | null = null;
  /**
   * Top right, for a finger or a mouse, while she is on a ride that can be
   * left ({@link setRideEndVisible}): "End ride". Escape and B do it too. It
   * presses `cancel`, so it is the same press as Escape and B, and `Game.tick`
   * is the one reader that ends the ride (Jim, 17 Dec 2026: "on mobile there
   * should be an end ride button in the top-right").
   */
  private readonly rideEnd: HTMLButtonElement;
  private rideEndVisible = false;

  private jetpackAvailable = false;
  private parachuteAvailable = false;

  private readonly input: InputSystem;
  private readonly touch = isTouchDevice();

  constructor(container: HTMLElement, input: InputSystem) {
    this.input = input;
    this.root = document.createElement('div');
    this.root.className = 'screen-controls';

    // Touch only — see the header. Held, not tapped, so it can also carry the
    // jet pack's hold-to-fly: see the class doc comment.
    if (this.touch) {
      const hop = this.button('screen-btn screen-btn--hop', 'hop', 'Hop');
      const hopLabel = label('hop');
      hop.append(hopLabel);
      this.root.append(hop);
      this.hop = hop;
      this.hopGlyph = hop.querySelector<HTMLElement>('.screen-glyph');
      this.hopLabel = hopLabel;
    }

    this.rideEnd = this.button('screen-btn ride-end', '✕', 'End ride', 'tap');
    this.rideEnd.append(label('End ride'));
    this.rideEnd.hidden = true;
    container.append(this.rideEnd);

    container.append(this.root);
  }

  /**
   * Whether she is on a ride she can leave (`Game.endableRide`). The button
   * shows for a finger, or while a mouse is what she is using; a keyboard and a
   * controller have Escape and B.
   */
  setRideEndVisible(leavable: boolean): void {
    const visible = leavable && (this.touch || this.input.mouseInUse);
    // Called every frame (`Game.updateHud`): written only when it changes.
    if (visible === this.rideEndVisible) return;
    this.rideEndVisible = visible;
    this.rideEnd.hidden = !visible;
    if (!visible) delete this.rideEnd.dataset.pressed;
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
    this.hop?.classList.toggle('screen-btn--jetpack', jetpack);
    this.hop?.classList.toggle('screen-btn--parachute', parachute);
    this.hop?.setAttribute('aria-label', parachute ? 'Jump out' : jetpack ? 'Hop, or hold to fly' : 'Hop');
    if (this.hopGlyph) {
      // The jet pack she is wearing, as the shop sells it (`ui/thingIcon.ts`).
      if (jetpack) this.hopGlyph.replaceChildren(thingIcon(catalogueThing(JETPACK_ID), 'rocket'));
      else this.hopGlyph.innerHTML = iconSvg(parachute ? 'parachute' : 'hop');
    }
    if (this.hopLabel) this.hopLabel.textContent = parachute ? 'jump out!' : jetpack ? 'hold to fly' : 'hop';
  }

  /** Fades the whole cluster in or out — used to hide it while a ride is on. */
  setVisible(visible: boolean): void {
    // Called every frame (`Game.updateHud`): written only when it changes.
    setDataFlag(this.root, 'hidden', visible ? 'false' : 'true');
    // A cluster that fades out under a finger never delivers the `pointerup`.
    if (!visible) this.input.clearVirtualHolds();
  }

  dispose(): void {
    this.input.clearVirtualHolds();
    this.rideEnd.remove();
    for (const button of this.buttons) button.replaceWith(button.cloneNode(true));
    this.root.remove();
  }

  /**
   * `hold` latches `jump` for as long as the thumb is down (the hop button);
   * `tap` sends one `cancel` press (the end-ride button).
   */
  /** `glyph` is one of the game's drawings, or the plain text ✕ — a flat mark every font draws the same. */
  private button(className: string, glyph: IconName | '✕', ariaLabel: string, kind: 'hold' | 'tap' = 'hold'): HTMLButtonElement {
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
      if (kind === 'tap') this.input.pressVirtual('cancel');
      else this.input.holdVirtual('jump', true);
      element.dataset.pressed = 'true';
    });
    const release = (): void => {
      delete element.dataset.pressed;
      if (kind === 'hold') this.input.holdVirtual('jump', false);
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
