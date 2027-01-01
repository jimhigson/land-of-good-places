import { actionBit, type ControlFrame, type ControlSource } from '../ControlFrame';
import type { MouseButtons } from '../devices/MouseButtons';
import type { MouseLayout } from '../layouts';

/**
 * **The mouse's buttons as one player's controls.** Walking by clicking is not
 * here: that is a tap, which `PointerControls` hears and `TapNavigator` walks.
 */
export class MouseSource implements ControlSource {
  readonly device: MouseButtons;
  private readonly layout: MouseLayout;

  constructor(device: MouseButtons, layout: MouseLayout) {
    this.device = device;
    this.layout = layout;
  }

  read(frame: ControlFrame): void {
    for (const button of this.device.buttons) {
      const action = this.layout[button];
      if (action) frame.held |= actionBit(action);
    }
  }
}
