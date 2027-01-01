import { actionBit, type ControlFrame, type ControlSource } from '../ControlFrame';
import type { KeyboardDevice } from '../devices/KeyboardDevice';
import type { BindingLayout } from '../layouts';

/**
 * **A keyboard as one player's controls**: the keys down this frame, read
 * through her layout. Keys that are somebody else's for now
 * (`KeyboardDevice.claim`) walk nobody and are no action.
 */
export class KeyboardSource implements ControlSource {
  readonly device: KeyboardDevice;
  readonly layout: BindingLayout;

  constructor(device: KeyboardDevice, layout: BindingLayout) {
    this.device = device;
    this.layout = layout;
  }

  read(frame: ControlFrame): void {
    const { move, peek, actions } = this.layout;
    let moveX = 0;
    let moveY = 0;
    for (const code of this.device.keys) {
      if (!this.device.means(code)) continue;
      const axis = move[code];
      if (axis) {
        moveX += axis[0];
        moveY += axis[1];
      }
      const look = peek[code];
      if (look) {
        frame.peekX += look[0];
        frame.peekY += look[1];
      }
      const action = actions[code];
      if (action) frame.held |= actionBit(action);
    }
    // Normalise so diagonal keyboard walking isn't 1.41x faster.
    const length = Math.hypot(moveX, moveY);
    if (length > 1) {
      moveX /= length;
      moveY /= length;
    }
    frame.moveX = moveX;
    frame.moveY = moveY;
    frame.hands = length > 0;
  }
}
