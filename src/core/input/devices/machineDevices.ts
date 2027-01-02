import { InputDevices } from './InputDevices';

/**
 * **This machine's one set of hardware**: the keyboard, the mouse and every
 * controller, read once a frame for whoever is reading.
 *
 * The screens before the park (`screenLoop.ts`), the screen where two players
 * choose their controls (`ui/DeviceScreen.ts`) and the game's players all read
 * this one, so a controller is the same controller, at the same index, to all
 * of them, and a key held as the park opens is still held in it.
 */
export const machineDevices = /* @__PURE__ */ new InputDevices();
