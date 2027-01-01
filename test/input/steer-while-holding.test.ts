import { describe, expect, it } from 'vitest';
import { PointerControls } from '../../src/core/input/PointerControls';

/**
 * By touch alone she holds the fly button with one finger and steers with the
 * other (Jim plays on his phone). A finger on that button is no part of a
 * pinch; two on the park that both move still are, and so is one on any other
 * button (#282).
 */

const page = new EventTarget();
(globalThis as { window: EventTarget }).window = page;

class FakeCanvas extends EventTarget {
  getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
    return { left: 0, top: 0, width: 400, height: 800 };
  }
  setPointerCapture(): void {}
  releasePointerCapture(): void {}
}

function rig() {
  const canvas = new FakeCanvas();
  const hop = new EventTarget();
  const chip = new EventTarget();
  const said: string[] = [];
  const controls = new PointerControls(canvas as unknown as HTMLCanvasElement, {
    onTap: () => said.push('tap'),
    onPinch: (delta) => said.push(delta > 0 ? 'zoom in' : 'zoom out'),
    onLookDrag: () => said.push('look'),
    onWheelZoom: () => undefined,
    onSteer: (point) => said.push(point ? `steer ${point.ndcX.toFixed(1)},${point.ndcY.toFixed(1)}` : 'steer ends'),
    holds: (target) => target === hop,
  });
  controls.attach();
  const send = (type: string, on: EventTarget, pointerId: number, clientX: number, clientY: number): void => {
    const event = new Event(type);
    const fields = { target: on, pointerId, clientX, clientY, pointerType: 'touch', button: 0 };
    for (const [key, value] of Object.entries(fields)) Object.defineProperty(event, key, { value });
    page.dispatchEvent(event);
  };
  return { canvas, hop, chip, said, send, done: () => controls.detach() };
}

describe('a finger on the park while another holds the fly button', () => {
  it('steers, live, on past the button being let go, and is no pinch, tap or look-around', () => {
    const { canvas, hop, said, send, done } = rig();
    send('pointerdown', hop, 1, 350, 750);
    send('pointerdown', canvas, 2, 200, 400);
    send('pointermove', canvas, 2, 300, 200);
    send('pointerup', hop, 1, 350, 750);
    send('pointermove', canvas, 2, 100, 200);
    send('pointerup', canvas, 2, 100, 200);
    expect(said).toEqual(['steer 0.0,0.0', 'steer 0.5,0.5', 'steer -0.5,0.5', 'steer ends']);
    done();
  });

  it('steers when the park was touched first', () => {
    const { canvas, hop, said, send, done } = rig();
    send('pointerdown', canvas, 2, 200, 400);
    send('pointerdown', hop, 1, 350, 750);
    expect(said).toEqual(['steer 0.0,0.0']);
    done();
  });

  it('gives way to a pinch of two fingers on the park, and a pinch may start on another button', () => {
    const { canvas, hop, chip, said, send, done } = rig();
    send('pointerdown', hop, 1, 350, 750);
    send('pointerdown', canvas, 2, 200, 400);
    // A second finger on the park is a pinch once both of them move, and not
    // before (1 Jan 2027): this one moving alone changes nothing.
    send('pointerdown', canvas, 3, 200, 300);
    send('pointermove', canvas, 3, 200, 100);
    send('pointermove', canvas, 2, 200, 600);
    send('pointermove', canvas, 3, 200, 50);
    for (const id of [1, 2, 3]) send('pointerup', canvas, id, 200, 50);
    send('pointerdown', chip, 4, 200, 400);
    send('pointerdown', canvas, 5, 200, 300);
    send('pointermove', chip, 4, 200, 430);
    send('pointermove', canvas, 5, 200, 100);
    send('pointermove', canvas, 5, 200, 50);
    expect(said).toEqual(['steer 0.0,0.0', 'steer 0.0,-0.5', 'steer ends', 'zoom in', 'zoom in', 'zoom in', 'zoom in']);
    done();
  });

  it('keeps the steering when a second finger only rests on the park, and that finger is no tap', () => {
    const { canvas, hop, said, send, done } = rig();
    send('pointerdown', hop, 1, 350, 750);
    send('pointerdown', canvas, 2, 200, 400);
    send('pointerdown', canvas, 3, 40, 760);
    send('pointermove', canvas, 2, 300, 200);
    send('pointerup', canvas, 3, 40, 760);
    send('pointerup', canvas, 2, 300, 200);
    expect(said).toEqual(['steer 0.0,0.0', 'steer 0.5,0.5', 'steer ends']);
    done();
  });
});
