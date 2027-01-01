import { mouseLook } from '../mouseLook';
import { GamepadHub } from './GamepadHub';
import { KeyboardDevice } from './KeyboardDevice';
import { MouseButtons } from './MouseButtons';

/**
 * **The machine's hardware, read once a frame, for however many players.**
 *
 * One keyboard, one mouse and every controller. None of them knows whose it
 * is: a player's controls (`InputSystem`) are given this set and a choice of
 * what on it is hers. One player alone has a set to herself and never sees it.
 *
 * ## Who starts the frame
 *
 * Nobody has to say. Each player's controls call {@link beginFrame} at the
 * top of their own update, and the hardware is read when a reader comes round
 * again: the first to ask in a frame reads it, and the others that frame share
 * what it read. So two players are updated one after the other, in any order
 * that stays the same, and a press is seen once by each, in the same frame.
 */
export class InputDevices {
  readonly keyboard = new KeyboardDevice();
  readonly gamepads = new GamepadHub();
  readonly mouse = new MouseButtons();

  /** Who has read the frame the devices now hold. */
  private readonly readers = new Set<object>();
  /** How many have asked to listen, and to what: it listens once. */
  private listeners = 0;
  private target: Window | null = null;

  /**
   * Starts listening on `target`, if nothing of this set is yet. Each player's
   * controls ask, and each asks {@link detach} once when it stops.
   */
  attach(target: Window): void {
    this.listeners += 1;
    if (this.listeners > 1) return;
    this.target = target;
    this.keyboard.attach(target);
    this.gamepads.attach(target);
    this.mouse.attach(target);
    mouseLook.attach();
  }

  /** Stops listening once everybody who asked has stopped. */
  detach(): void {
    if (this.listeners === 0) return;
    this.listeners -= 1;
    if (this.listeners > 0 || !this.target) return;
    this.keyboard.detach(this.target);
    this.gamepads.detach(this.target);
    this.mouse.detach(this.target);
    this.target = null;
    mouseLook.detach();
  }

  /**
   * `reader` is about to read its frame: reads the hardware first if `reader`
   * has already had the frame there is, or nobody has.
   */
  beginFrame(reader: object): void {
    if (this.readers.size > 0 && !this.readers.has(reader)) {
      this.readers.add(reader);
      return;
    }
    this.readers.clear();
    this.readers.add(reader);
    this.keyboard.poll();
    this.gamepads.poll();
    this.mouse.poll();
  }
}
