import { describe, expect, it } from 'vitest';
import type { PointerView } from '../../src/core/input/PointerControls';
import { pointerRig, type RigOptions } from './pointerRig';

/**
 * Two children share one screen, each with her own part of it. A finger is
 * the player's whose view it came down in, for as long as it is down, and
 * what it is part of (a tap, the double-tap it may finish, a look-around, a
 * steer, a pinch) is kept apart for each of them. The mouse is player one's
 * wherever it is.
 *
 * The screen here is the rig's 400 by 800, split across: player one has the
 * top, player two the bottom, and the 20 pixels between them are nobody's.
 */
const TOP: PointerView = { owner: 0, left: 0, top: 0, width: 400, height: 390 };
const BOTTOM: PointerView = { owner: 1, left: 0, top: 410, width: 400, height: 390 };
const VIEWS = [TOP, BOTTOM];
const viewAt = (x: number, y: number): PointerView | null =>
  VIEWS.find((view) => x >= view.left && x < view.left + view.width && y >= view.top && y < view.top + view.height) ?? null;

const shared: RigOptions = { owners: true, controls: { viewAt } };
/** The same, with player one's view on offer wherever the mouse is. */
const sharedWithMouse: RigOptions = { owners: true, hover: true, controls: { viewAt, viewOf: (owner) => VIEWS[owner] ?? null } };

/** What was said without where: `p1 tap`, `p2 double-tap`. */
const words = (said: readonly string[]): string[] => said.map((line) => line.replace(/ -?\d.*$/, ''));

describe('the wheel is the mouse’s, and the mouse is player one’s', () => {
  /** A wheel notch at a point of the page, as a browser sends one. */
  const wheel = (on: EventTarget, clientX: number, clientY: number): void => {
    const event = new Event('wheel', { cancelable: true });
    for (const [key, value] of Object.entries({ deltaY: -100, deltaMode: 0, clientX, clientY })) Object.defineProperty(event, key, { value });
    on.dispatchEvent(event);
  };

  // Seen red (1 Jan 2027) with the test of whose view it is over taken out of `onWheel`:
  // "expected [ 'p1 wheel 1', 'p1 wheel 1' ] to deeply equal [ 'p1 wheel 1' ]".
  it('over her own view it zooms; over the other player’s it does nothing', () => {
    const { canvas, said, done } = pointerRig(sharedWithMouse);
    wheel(canvas, 200, 195);
    expect(said).toEqual(['p1 wheel 1']);
    wheel(canvas, 200, 605);
    expect(said).toEqual(['p1 wheel 1']);
    done();
  });

  it('with one view it zooms wherever it is, as ever', () => {
    const { canvas, said, done } = pointerRig({ owners: true });
    wheel(canvas, 200, 605);
    expect(said).toEqual(['p1 wheel 1']);
    done();
  });
});

describe('a finger is the player’s whose view it came down in', () => {
  it('one finger in each view are two taps, each its owner’s and each measured in its own view', () => {
    const { canvas, said, send, done } = pointerRig(shared);
    send('pointerdown', canvas, 1, 200, 195);
    send('pointerdown', canvas, 2, 300, 605);
    send('pointerup', canvas, 1, 200, 195);
    send('pointerup', canvas, 2, 300, 605);
    expect(said).toEqual(['p1 tap 0.00,0.00', 'p2 tap 0.50,0.00']);
    done();
  });

  it('two fingers in two views moving apart are two look-arounds and never a pinch', () => {
    const { canvas, said, send, done } = pointerRig(shared);
    send('pointerdown', canvas, 1, 200, 195);
    send('pointerdown', canvas, 2, 200, 605);
    for (let i = 1; i <= 6; i += 1) {
      send('pointermove', canvas, 1, 200, 195 - i * 10);
      send('pointermove', canvas, 2, 200, 605 + i * 10);
    }
    send('pointerup', canvas, 1, 200, 135);
    send('pointerup', canvas, 2, 200, 665);
    expect(said).toHaveLength(10);
    expect(new Set(said)).toEqual(new Set(['p1 look 0,-10', 'p2 look 0,10']));
    done();
  });

  it('a pinch in one view says whose it is, and does not cost the other player her tap', () => {
    const { canvas, said, send, tap, done } = pointerRig(shared);
    send('pointerdown', canvas, 1, 150, 605);
    send('pointerdown', canvas, 2, 250, 605);
    for (let i = 1; i <= 5; i += 1) {
      send('pointermove', canvas, 1, 150 - i * 6, 605);
      send('pointermove', canvas, 2, 250 + i * 6, 605);
    }
    tap(canvas, 3, 200, 195);
    for (let i = 6; i <= 10; i += 1) {
      send('pointermove', canvas, 1, 150 - i * 6, 605);
      send('pointermove', canvas, 2, 250 + i * 6, 605);
    }
    expect(said.filter((line) => line.startsWith('p1'))).toEqual(['p1 tap 0.00,0.00']);
    const hers = said.filter((line) => line.startsWith('p2'));
    expect(hers.length).toBeGreaterThan(8);
    expect(new Set(hers)).toEqual(new Set(['p2 zoom in']));
    done();
  });

  it('a finger dragged out of its view is still its owner’s, and still measured in the view it left', () => {
    const { canvas, hop, said, send, done } = pointerRig(shared);
    send('pointerdown', hop, 1, 350, 350);
    send('pointerdown', canvas, 2, 200, 195);
    send('pointermove', canvas, 2, 200, 585);
    send('pointerup', canvas, 2, 200, 585);
    expect(said).toEqual(['p1 steer 0.00,0.00', 'p1 steer 0.00,-2.00', 'p1 steer ends']);
    done();
  });

  it('a button held in one view makes nobody steer in the other', () => {
    const { canvas, hop, said, send, tap, done } = pointerRig(shared);
    send('pointerdown', hop, 1, 350, 350);
    tap(canvas, 2, 200, 605);
    send('pointerdown', canvas, 3, 200, 195);
    expect(said).toEqual(['p2 tap 0.00,0.00', 'p1 steer 0.00,0.00']);
    done();
  });

  it('a finger that comes down between the views is nobody’s', () => {
    const { canvas, said, send, tap, done } = pointerRig(shared);
    tap(canvas, 1, 200, 400);
    send('pointerdown', canvas, 2, 200, 400);
    for (let i = 1; i <= 6; i += 1) send('pointermove', canvas, 2, 200, 400 - i * 10);
    send('pointerup', canvas, 2, 200, 340);
    expect(said).toEqual([]);
    done();
  });

  it('keeps its view even if the caller hands every answer back in one object', () => {
    const scratch = { owner: 0, left: 0, top: 0, width: 0, height: 0 };
    const reused = (x: number, y: number): PointerView | null => {
      const view = viewAt(x, y);
      return view ? Object.assign(scratch, view) : null;
    };
    const { canvas, said, send, done } = pointerRig({ owners: true, controls: { viewAt: reused } });
    send('pointerdown', canvas, 1, 200, 195);
    send('pointerdown', canvas, 2, 200, 605);
    send('pointerup', canvas, 1, 200, 195);
    send('pointerup', canvas, 2, 200, 605);
    expect(said).toEqual(['p1 tap 0.00,0.00', 'p2 tap 0.00,0.00']);
    done();
  });
});

describe('a double-tap is one player’s two taps', () => {
  // Thirty pixels apart and a tenth of a second: a double-tap, if they were one player's.
  const FIRST = [200, 385] as const;
  const SECOND = [200, 415] as const;

  it('the control: on a screen that is not shared, these two taps are a double-tap', () => {
    const { canvas, said, tap, done } = pointerRig();
    tap(canvas, 1, ...FIRST, { at: 0 });
    tap(canvas, 2, ...SECOND, { at: 100 });
    expect(words(said)).toEqual(['tap', 'double-tap']);
    done();
  });

  it('a tap in view 0, then one in view 1 inside the double-tap time, is not a double-tap', () => {
    const { canvas, said, tap, done } = pointerRig(shared);
    tap(canvas, 1, ...FIRST, { at: 0 });
    tap(canvas, 2, ...SECOND, { at: 100 });
    expect(words(said)).toEqual(['p1 tap', 'p2 tap']);
    done();
  });

  it('and player two’s tap in between does not lose player one her own double-tap', () => {
    const { canvas, said, tap, done } = pointerRig(shared);
    tap(canvas, 1, ...FIRST, { at: 0 });
    tap(canvas, 2, ...SECOND, { at: 100 });
    tap(canvas, 1, ...FIRST, { at: 200 });
    expect(words(said)).toEqual(['p1 tap', 'p2 tap', 'p1 double-tap']);
    done();
  });
});

describe('the mouse is player one’s wherever it is', () => {
  const byMouse = { pointerType: 'mouse' } as const;

  it('a mouse over view 1 is owner 0, measured in player one’s view and outside it', () => {
    const { canvas, said, send, tap, done } = pointerRig(sharedWithMouse);
    send('pointermove', canvas, 1, 200, 605, byMouse);
    tap(canvas, 1, 200, 605, byMouse);
    expect(said).toEqual(['p1 hover 0.00,-2.10', 'p1 tap 0.00,-2.10 by mouse']);
    done();
  });

  it('a mouse drag that starts over view 1 looks around for player one', () => {
    const { canvas, said, drag, done } = pointerRig(sharedWithMouse);
    drag(canvas, 1, [[200, 605], [200, 625], [200, 645]], byMouse);
    expect(said.filter((line) => !line.includes('hover'))).toEqual(['p1 look 0,20', 'p1 look 0,20']);
    done();
  });

  it('with nobody to say where player one’s view is, a mouse over view 1 points at nothing', () => {
    const { canvas, said, send, tap, done } = pointerRig({ ...shared, hover: true });
    send('pointermove', canvas, 1, 200, 605, byMouse);
    send('pointermove', canvas, 1, 210, 605, byMouse);
    tap(canvas, 1, 210, 605, byMouse);
    expect(said).toEqual(['hover gone']);
    send('pointermove', canvas, 1, 200, 195, byMouse);
    tap(canvas, 1, 200, 195, byMouse);
    expect(said.slice(1)).toEqual(['p1 hover 0.00,0.00', 'p1 tap 0.00,0.00 by mouse']);
    done();
  });

  it('the wheel is player one’s', () => {
    const { canvas, said, done } = pointerRig(shared);
    const event = new Event('wheel', { cancelable: true });
    Object.defineProperty(event, 'deltaY', { value: -100 });
    Object.defineProperty(event, 'deltaMode', { value: 0 });
    canvas.dispatchEvent(event);
    expect(said).toEqual(['p1 wheel 1']);
    done();
  });
});

describe('with no views given, the whole canvas is player one’s', () => {
  it('every pointer is owner 0, measured in the whole canvas', () => {
    const { canvas, said, send, tap, drag, done } = pointerRig({ owners: true });
    tap(canvas, 1, 300, 200);
    drag(canvas, 2, [[200, 400], [200, 420], [200, 440]]);
    send('pointerup', canvas, 2, 200, 440);
    expect(said).toEqual(['p1 tap 0.50,0.50', 'p1 look 0,20', 'p1 look 0,20']);
    done();
  });

  it('the canvas is measured once, not at every move of the mouse, and again after the window changes size', () => {
    const { canvas, said, send, tap, resize, done } = pointerRig({ hover: true });
    for (let i = 0; i < 5; i += 1) send('pointermove', canvas, 1, 100 + i * 20, 400, { pointerType: 'mouse' });
    tap(canvas, 1, 200, 400, { pointerType: 'mouse' });
    expect(said).toHaveLength(6);
    expect(canvas.measured).toBe(1);
    resize();
    send('pointermove', canvas, 1, 100, 400, { pointerType: 'mouse' });
    send('pointermove', canvas, 1, 120, 400, { pointerType: 'mouse' });
    expect(canvas.measured).toBe(2);
    done();
  });
});
