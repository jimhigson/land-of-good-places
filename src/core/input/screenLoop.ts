import { machineDevices } from './devices/machineDevices';
import { InputSystem } from './InputSystem';
import { screens } from './Screens';

/**
 * **The controls before there is a park**: the update gate, who is playing, the
 * character creator, the button on the bus, a park that will not open.
 *
 * `Game.tick` reads the controls once it runs; until then this does, once a
 * frame, for whichever of the {@link screens} is open. `Game.start` stops it.
 */
let running: { input: InputSystem; frame: number } | null = null;
const owner = /* @__PURE__ */ screens.owner(false);

export function startScreenLoop(): void {
  if (running) return;
  const input = new InputSystem({ devices: machineDevices });
  input.attach();
  let last = performance.now();
  const tick = (now: number): void => {
    if (!running) return;
    running.frame = requestAnimationFrame(tick);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    input.update();
    const pressed = input.takeInteractPress();
    if (!owner.control(input, dt)) return;
    if (pressed) screens.press();
  };
  running = { input, frame: requestAnimationFrame(tick) };
}

export function stopScreenLoop(): void {
  if (!running) return;
  cancelAnimationFrame(running.frame);
  running.input.detach();
  running = null;
}
