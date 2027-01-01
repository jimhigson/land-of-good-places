import '../../scripts/headless-dom.mjs';
import { describe, expect, it, vi } from 'vitest';
import { mouseLook } from '../../src/core/input/mouseLook';
import { RideCamera } from '../../src/core/RideCamera';

/**
 * **The mouse looks round its own child's ride, and nobody else's.** Found by
 * playing it, 1 Jan 2027: "Click, then move the mouse to look around!" was up
 * across the middle of the whole screen while player two (the keyboard) rode
 * the castle's slide and player one (the mouse) stood in the mall. The hint is
 * shown while a view asks the mouse (`mouseLook.offered`), so a ride that is
 * another child's must not ask.
 *
 * Seen red with `RideCamera.update` asking whatever `mouse` says:
 * `expected "turn" to not be called at all, but actually been called 1 times`.
 */
describe("a ride's camera and the mouse", () => {
  it("another child's ride never asks the mouse; player one's does", () => {
    const asked = vi.spyOn(mouseLook, 'turn');
    const view = new RideCamera({ sensorLook: false });
    view.mouse = false;
    view.update(1 / 60, 0);
    expect(asked).not.toHaveBeenCalled();
    // The control: hers, as every ride with one player.
    view.mouse = true;
    view.update(1 / 60, 0);
    expect(asked).toHaveBeenCalledTimes(1);
    asked.mockRestore();
  });

  it('is the mouse\'s unless told otherwise: one player', () => {
    expect(new RideCamera({ sensorLook: false }).mouse).toBe(true);
  });
});
