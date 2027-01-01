import { PointerControls, type PointerControlsOptions } from '../../src/core/input/PointerControls';

/**
 * A page, a canvas and a `PointerControls` between them, for the tests that
 * put fingers on the glass. There is no jsdom in this project, so the page is
 * a bare `EventTarget` standing in for `window` and each event is a plain
 * `Event` with the fields a `PointerEvent` would carry defined onto it, the
 * way `steer-while-holding.test.ts` does it.
 *
 * Everything the controls say is written down in `said`, in order, in words:
 * a test reads as what she did and what the game made of it.
 */

const page = new EventTarget();
(globalThis as { window: EventTarget }).window = page;

/** The picture, in client pixels. Its middle is NDC 0,0. */
export const CANVAS = { left: 0, top: 0, width: 400, height: 800 } as const;

export class FakeCanvas extends EventTarget {
  /** How many times the page was asked to lay itself out for us. */
  measured = 0;
  getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
    this.measured += 1;
    return CANVAS;
  }
  setPointerCapture(): void {}
  releasePointerCapture(): void {}
}

/** What an event carries beyond where it is. Times are milliseconds on the event's own clock. */
export interface Sent {
  readonly at?: number;
  readonly pointerType?: 'touch' | 'mouse' | 'pen';
}

/** How a rig differs from one finger-owner, one canvas and no mouse to speak of. */
export interface RigOptions {
  /** Options for the controls themselves: the views, mostly. */
  readonly controls?: Partial<PointerControlsOptions>;
  /** Start every line of `said` with whose it was: `p1`, `p2`. */
  readonly owners?: boolean;
  /** Write down where the mouse hovers too. Off by default: every finger that comes down says the mouse has gone. */
  readonly hover?: boolean;
}

export interface PointerRig {
  readonly canvas: FakeCanvas;
  /** The button that is held to work it: the hop button. */
  readonly hop: EventTarget;
  /** Any other button that floats over the park. */
  readonly chip: EventTarget;
  readonly said: string[];
  send(type: string, on: EventTarget, pointerId: number, clientX: number, clientY: number, more?: Sent): void;
  /** Down, then along `path` a point at a time: a finger that is still on the glass at the end. */
  drag(on: EventTarget, pointerId: number, path: readonly (readonly [number, number])[], more?: Sent): void;
  /** Down and up in one place. */
  tap(on: EventTarget, pointerId: number, clientX: number, clientY: number, more?: Sent): void;
  resize(): void;
  done(): void;
}

const place = (ndcX: number, ndcY: number): string => `${ndcX.toFixed(2)},${ndcY.toFixed(2)}`;

export function pointerRig(options: RigOptions = {}): PointerRig {
  const canvas = new FakeCanvas();
  const hop = new EventTarget();
  const chip = new EventTarget();
  const said: string[] = [];
  const who = (owner: number): string => (options.owners ? `p${owner + 1} ` : '');
  const controls = new PointerControls(canvas as unknown as HTMLCanvasElement, {
    onTap: (point) =>
      said.push(
        `${who(point.owner)}${point.doubleTap ? 'double-tap' : 'tap'} ${place(point.ndcX, point.ndcY)}${point.mouse ? ' by mouse' : ''}`,
      ),
    onPinch: (delta, owner) => said.push(`${who(owner)}${delta > 0 ? 'zoom in' : 'zoom out'}`),
    onLookDrag: (dx, dy, owner) => said.push(`${who(owner)}look ${dx},${dy}`),
    onWheelZoom: (notches, owner) => said.push(`${who(owner)}wheel ${notches}`),
    onSteer: (point, owner) =>
      said.push(`${who(owner)}${point ? `steer ${place(point.ndcX, point.ndcY)}` : 'steer ends'}`),
    ...(options.hover
      ? {
          onHover: (point: { owner: number; ndcX: number; ndcY: number } | null) =>
            said.push(point ? `${who(point.owner)}hover ${place(point.ndcX, point.ndcY)}` : 'hover gone'),
        }
      : {}),
    holds: (target) => target === hop,
    ...options.controls,
  });
  controls.attach();

  // The clock the events are stamped with when a test does not say: each one a
  // millisecond after the last, so a whole gesture is well inside a tap's time.
  let clock = 0;
  const send: PointerRig['send'] = (type, on, pointerId, clientX, clientY, more = {}) => {
    clock = more.at ?? clock + 1;
    const event = new Event(type);
    const fields = {
      target: on,
      pointerId,
      clientX,
      clientY,
      pointerType: more.pointerType ?? 'touch',
      button: 0,
      timeStamp: clock,
    };
    for (const [key, value] of Object.entries(fields)) Object.defineProperty(event, key, { value });
    page.dispatchEvent(event);
  };
  return {
    canvas,
    hop,
    chip,
    said,
    send,
    drag(on, pointerId, path, more) {
      const [first, ...rest] = path;
      if (!first) return;
      send('pointerdown', on, pointerId, first[0], first[1], more);
      for (const [x, y] of rest) send('pointermove', on, pointerId, x, y, more?.pointerType ? { pointerType: more.pointerType } : {});
    },
    tap(on, pointerId, clientX, clientY, more) {
      send('pointerdown', on, pointerId, clientX, clientY, more);
      send('pointerup', on, pointerId, clientX, clientY, more?.pointerType ? { pointerType: more.pointerType } : {});
    },
    resize: () => void page.dispatchEvent(new Event('resize')),
    done: () => controls.detach(),
  };
}

/** `from` to `to` in even steps, both ends included. */
export function line(
  from: readonly [number, number],
  to: readonly [number, number],
  steps = 10,
): (readonly [number, number])[] {
  const path: (readonly [number, number])[] = [];
  for (let i = 0; i <= steps; i += 1) {
    path.push([from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps]);
  }
  return path;
}
