import { fingersAreHers, type PlayerDevices } from './deviceSplit';

/** What of a child this reads and changes (`PlayerSession`). */
export interface DeviceHolder {
  devices: PlayerDevices;
  readonly input: { readonly gamepadConnected: boolean; setKeyboard(hers: boolean): void };
}

/** A bit for each thing a child could be given: see {@link offersFor}. */
export const OFFER_KEYBOARD = 1;
export const OFFER_TOUCH = 2;

/** Whether she has anything to play with but a controller. `touchScreen`: the machine has glass to touch. */
function hasMoreThanAPad(devices: PlayerDevices, touchScreen: boolean): boolean {
  return devices.keyboard || devices.mouse || (touchScreen && fingersAreHers(devices));
}

/**
 * **A child whose controller is all she has, and it is away.** Jim, 2 Jan
 * 2027: a pad-only child whose pad is gone for good can be given another
 * device from the pause card. Until she is, she stands still while the other
 * child plays.
 */
export function stranded(child: DeviceHolder, touchScreen: boolean): boolean {
  return child.devices.gamepad !== false && !child.input.gamepadConnected && !hasMoreThanAPad(child.devices, touchScreen);
}

/**
 * **What player `index` could be given instead**, as bits; 0 for a child who
 * is not {@link stranded}.
 *
 * - **The keyboard**, where it is nobody's, or is a child's who has something
 *   else to play with as well (the mouse, a controller that is there, her
 *   half of the glass): she keeps that. Never taken from a child who has only
 *   the keyboard.
 * - **Her half of the glass**, on a machine with a touch screen.
 *
 * Another controller needs no offer: one that nobody has is hers the moment
 * a button on it is pressed (`padWatch.ts`).
 */
export function offersFor(index: number, children: readonly DeviceHolder[], touchScreen: boolean): number {
  const child = children[index];
  if (!child || !stranded(child, touchScreen)) return 0;
  let offers = touchScreen ? OFFER_TOUCH : 0;
  let keyboardFree = true;
  for (const other of children) {
    if (other === child || !other.devices.keyboard) continue;
    const { devices } = other;
    if (!(devices.mouse || (devices.gamepad !== false && other.input.gamepadConnected) || (touchScreen && fingersAreHers(devices)))) keyboardFree = false;
  }
  if (keyboardFree) offers |= OFFER_KEYBOARD;
  return offers;
}

/** Whether the keyboard is nobody's: then a key pressed on it, while it is offered, is the asking. */
export function keyboardIsNobodys(children: readonly DeviceHolder[]): boolean {
  return !children.some((child) => child.devices.keyboard);
}

/** Gives player `index` what was offered ({@link OFFER_KEYBOARD} or {@link OFFER_TOUCH}). Her controller is still hers when it wakes. */
export function giveDevice(index: number, offer: number, children: readonly DeviceHolder[]): void {
  const child = children[index];
  if (!child) return;
  if (offer === OFFER_TOUCH) {
    child.devices = { ...child.devices, touch: true };
    return;
  }
  for (const other of children) {
    if (other === child || !other.devices.keyboard) continue;
    other.devices = { ...other.devices, keyboard: false };
    other.input.setKeyboard(false);
  }
  child.devices = { ...child.devices, keyboard: true };
  child.input.setKeyboard(true);
}
