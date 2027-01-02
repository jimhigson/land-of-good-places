import { isTouchDevice } from '../../core/device';
import type { InputDevices } from '../../core/input/devices/InputDevices';
import type { KeyboardWatcher } from '../../core/input/devices/KeyboardDevice';
import type { MouseWatcher } from '../../core/input/devices/MouseButtons';
import type { DevicesPresent } from './playSetup';

/**
 * **What there is on this machine to play with, as far as a page can tell.**
 *
 * A browser says which controllers there are (once a button on each has been
 * pressed) and whether there is a touch screen. It never says there is a
 * keyboard or a mouse. So: a machine whose main pointer is a fine one (a
 * mouse, a trackpad) is taken to have both, and a phone or a tablet is taken
 * to have neither until a key goes down or a mouse moves, which is then as
 * good as being told.
 */
export class Presence implements KeyboardWatcher, MouseWatcher {
  private readonly devices: InputDevices;
  private readonly touch: boolean;
  private keyboard: boolean;
  private mouse: boolean;

  constructor(devices: InputDevices, touch: boolean = isTouchDevice(), desk: boolean = !touch || finePointer()) {
    this.devices = devices;
    this.touch = touch;
    this.keyboard = desk;
    this.mouse = desk;
    devices.keyboard.watch(this);
    devices.mouse.watch(this);
  }

  /** What there is now. The controllers are as of the frame the devices last read. */
  read(): DevicesPresent {
    return { keyboard: this.keyboard, mouse: this.mouse, touch: this.touch, pads: [...this.devices.gamepads.connected] };
  }

  close(): void {
    this.devices.keyboard.unwatch(this);
    this.devices.mouse.unwatch(this);
  }

  keyDown(): void {
    this.keyboard = true;
  }

  mouseMoved(): void {
    this.mouse = true;
  }

  mouseDown(): void {
    this.mouse = true;
  }

  pointerDown(): void {
    // A finger is a pointer too: only a real mouse counts, above.
  }
}

function finePointer(): boolean {
  return typeof window !== 'undefined' && (window.matchMedia?.('(pointer: fine)').matches ?? false);
}
