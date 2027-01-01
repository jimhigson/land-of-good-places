import { clamp } from '../../mathUtils';
import { ALL_ACTION_BITS, blankFrame, copyFrame, type ControlFrame, type ControlSource } from '../ControlFrame';

const NOTHING: Readonly<ControlFrame> = /* @__PURE__ */ blankFrame();

const number = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/**
 * **A player who is not at this machine**: her controls arrive as frames, from
 * wherever they are really read, and {@link push} hands each one over. This is
 * the door a network leaves open; nothing uses it yet.
 *
 * Frames come when they come, not once for each of ours. The newest is what
 * she is asking for, and anything she held in a frame we never read is still
 * held for one of ours, so a press is not lost between two machines' clocks
 * any more than a quick key is between two frames.
 *
 * What comes from somewhere else is not trusted to be a frame: numbers are
 * made finite and kept in range, and a push no longer than 1.
 */
export class RemoteSource implements ControlSource {
  private readonly latest = blankFrame();
  /** Held in a frame pushed since the last read. */
  private tapped = 0;

  /** Her controls as they now are. The frame is copied: it is the caller's to reuse. */
  push(frame: Readonly<ControlFrame>): void {
    const to = this.latest;
    let moveX = number(frame.moveX);
    let moveY = number(frame.moveY);
    const length = Math.hypot(moveX, moveY);
    if (length > 1) {
      moveX /= length;
      moveY /= length;
    }
    to.moveX = moveX;
    to.moveY = moveY;
    to.peekX = clamp(number(frame.peekX), -1, 1);
    to.peekY = clamp(number(frame.peekY), -1, 1);
    to.held = number(frame.held) & ALL_ACTION_BITS;
    to.pulled = number(frame.pulled) & to.held;
    to.zoomIn = clamp(number(frame.zoomIn), 0, 1);
    to.zoomOut = clamp(number(frame.zoomOut), 0, 1);
    to.hands = frame.hands === true;
    this.tapped |= to.held;
  }

  /** She has gone: lets go of everything. */
  drop(): void {
    copyFrame(NOTHING, this.latest);
    this.tapped = 0;
  }

  read(frame: ControlFrame): void {
    copyFrame(this.latest, frame);
    frame.held |= this.tapped;
    this.tapped = 0;
  }
}
