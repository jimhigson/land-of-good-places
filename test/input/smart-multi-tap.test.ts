import { describe, expect, it } from 'vitest';
import { TAP_MAX_DRIFT_PX, TAP_MAX_MILLISECONDS } from '../../src/core/input/tapGesture';
import { line, pointerRig } from './pointerRig';

/**
 * Jim, 1 January 2027: *"Already in single player, children struggle to not
 * press [the screen] in a second location by accident and their real taps
 * don't get registered."*
 *
 * A second finger used to turn both into a pinch the moment it touched the
 * glass, so the thumb of the hand holding the phone, resting on the edge of
 * the picture, ate every tap the other hand made. Now a finger that is not
 * moving is nobody's pinch: two fingers are a zoom only once they have moved
 * and the gap between them has changed.
 */

/** The thumb of the hand that holds the phone: low in the corner, and it stays. */
const THUMB = [40, 760] as const;

/**
 * Long enough after a finger came down that it is resting there and is not
 * the other half of whatever the next finger does (`cameDownTogether`).
 */
const LATER = TAP_MAX_MILLISECONDS + 1;

describe('a stray finger does not lose her the tap', () => {
  it('a finger resting on the park, then a tap elsewhere, is a tap', () => {
    const { canvas, said, send, tap, done } = pointerRig();
    send('pointerdown', canvas, 1, ...THUMB);
    tap(canvas, 2, 200, 400);
    expect(said).toEqual(['tap 0.00,0.00']);
    done();
  });

  it('the resting finger lifting much later is not a tap of its own', () => {
    const { canvas, said, send, tap, done } = pointerRig();
    send('pointerdown', canvas, 1, ...THUMB, { at: 0 });
    tap(canvas, 2, 200, 400, { at: 300 });
    send('pointerup', canvas, 1, ...THUMB, { at: TAP_MAX_MILLISECONDS + 400 });
    expect(said).toEqual(['tap 0.00,0.00']);
    done();
  });

  it('a thumb that shifts under her grip and a tap that wobbles are still a tap', () => {
    const { canvas, said, send, done } = pointerRig();
    send('pointerdown', canvas, 1, ...THUMB);
    send('pointerdown', canvas, 2, 200, 400);
    send('pointermove', canvas, 1, THUMB[0] + 3, THUMB[1] - 2);
    send('pointermove', canvas, 2, 200 + TAP_MAX_DRIFT_PX - 4, 400);
    send('pointermove', canvas, 1, THUMB[0] + 4, THUMB[1] - 4);
    send('pointerup', canvas, 2, 200 + TAP_MAX_DRIFT_PX - 4, 400);
    expect(said).toEqual(['tap 0.07,0.00']);
    done();
  });

  it('a thumb that slips, and a tap that wobbles away from it, are still a tap', () => {
    // The thumb goes 8 px one way and the tap 14 px the other, along the line
    // between them, so the gap grows by 22 px: more than a pinch asks of it.
    // It is no pinch because the finger that went furthest could still be a tap.
    const { canvas, said, send, done } = pointerRig();
    send('pointerdown', canvas, 1, ...THUMB);
    send('pointerdown', canvas, 2, 200, 400);
    send('pointermove', canvas, 1, THUMB[0] - 3, THUMB[1] + 7);
    send('pointermove', canvas, 2, 206, 387);
    send('pointerup', canvas, 2, 206, 387);
    expect(said.map((line) => line.split(' ')[0])).toEqual(['tap']);
    done();
  });

  it('a finger pressing a button over the park does not lose it either', () => {
    const { canvas, chip, said, send, tap, done } = pointerRig();
    send('pointerdown', chip, 1, 350, 80);
    tap(canvas, 2, 200, 400);
    send('pointerup', chip, 1, 350, 80);
    expect(said).toEqual(['tap 0.00,0.00']);
    done();
  });

  it('two fingers that each tap are two taps, each where it was', () => {
    const { canvas, said, send, done } = pointerRig();
    send('pointerdown', canvas, 1, 100, 200);
    send('pointerdown', canvas, 2, 300, 600);
    send('pointerup', canvas, 1, 100, 200);
    send('pointerup', canvas, 2, 300, 600);
    expect(said).toEqual(['tap -0.50,0.50', 'tap 0.50,-0.50']);
    done();
  });

  it('a third finger taps while two rest', () => {
    const { canvas, chip, said, send, tap, done } = pointerRig();
    send('pointerdown', canvas, 1, ...THUMB);
    send('pointerdown', chip, 2, 350, 80);
    tap(canvas, 3, 200, 400);
    expect(said).toEqual(['tap 0.00,0.00']);
    done();
  });
});

describe('one finger still looks around with another resting', () => {
  it('a drag with a resting finger down looks around, and is no tap and no zoom', () => {
    const { canvas, said, send, drag, done } = pointerRig();
    send('pointerdown', canvas, 1, ...THUMB, { at: 0 });
    drag(canvas, 2, line([200, 400], [260, 400], 6), { at: LATER });
    send('pointerup', canvas, 2, 260, 400);
    // The first 18 px find out it is not a tap; the move that crosses the line already pans.
    expect(said).toEqual(['look 10,0', 'look 10,0', 'look 10,0', 'look 10,0', 'look 10,0']);
    done();
  });

  it('a drag that was already looking goes on looking when a finger comes to rest', () => {
    const { canvas, said, send, drag, done } = pointerRig();
    drag(canvas, 1, line([200, 400], [230, 400], 3));
    send('pointerdown', canvas, 2, ...THUMB);
    send('pointermove', canvas, 1, 240, 400);
    send('pointermove', canvas, 1, 250, 400);
    expect(said).toEqual(['look 10,0', 'look 10,0', 'look 10,0', 'look 10,0']);
    done();
  });
});

describe('two fingers that move are still a zoom', () => {
  it('two fingers moving apart is a pinch, and no tap and no look-around', () => {
    const { canvas, said, send, done } = pointerRig();
    send('pointerdown', canvas, 1, 150, 400);
    send('pointerdown', canvas, 2, 250, 400);
    for (let i = 1; i <= 10; i += 1) {
      send('pointermove', canvas, 1, 150 - i * 6, 400);
      send('pointermove', canvas, 2, 250 + i * 6, 400);
    }
    send('pointerup', canvas, 1, 90, 400);
    send('pointerup', canvas, 2, 310, 400);
    expect(said.length).toBeGreaterThan(5);
    expect(new Set(said)).toEqual(new Set(['zoom in']));
    done();
  });

  it('the whole spread zooms: what it took to find out it was a pinch is not lost', () => {
    let zoomed = 1;
    const { canvas, send, done } = pointerRig({ controls: { onPinch: (delta) => void (zoomed *= 1 + delta) } });
    send('pointerdown', canvas, 1, 150, 400);
    send('pointerdown', canvas, 2, 250, 400);
    for (let i = 1; i <= 10; i += 1) {
      send('pointermove', canvas, 1, 150 - i * 6, 400);
      send('pointermove', canvas, 2, 250 + i * 6, 400);
    }
    // 100 px apart when the second came down, 220 px apart now.
    expect(zoomed).toBeCloseTo(2.2, 6);
    done();
  });

  it('a finger that was looking around, then joined in a pinch, zooms only from where the pinch began', () => {
    let zoomed = 1;
    const looks: number[] = [];
    const { canvas, send, drag, done } = pointerRig({
      controls: { onPinch: (delta) => void (zoomed *= 1 + delta), onLookDrag: (dx) => void looks.push(dx) },
    });
    send('pointerdown', canvas, 1, 100, 400, { at: 0 });
    // The first has been resting a while. The second comes down 100 px away and pans 100 px further off.
    drag(canvas, 2, [[200, 400], [220, 400], [300, 400]], { at: LATER });
    expect(looks).toEqual([20, 80]);
    // Now the first moves too: a pinch, from a gap of 200 that has already panned the park.
    send('pointermove', canvas, 1, 80, 400);
    expect(zoomed).toBe(1);
    send('pointermove', canvas, 1, 60, 400);
    expect(zoomed).toBeCloseTo(240 / 220, 6);
    expect(looks).toEqual([20, 80]);
    done();
  });

  it('two fingers closing zoom out', () => {
    const { canvas, said, send, done } = pointerRig();
    send('pointerdown', canvas, 1, 80, 400);
    send('pointerdown', canvas, 2, 320, 400);
    for (let i = 1; i <= 10; i += 1) {
      send('pointermove', canvas, 1, 80 + i * 6, 400);
      send('pointermove', canvas, 2, 320 - i * 6, 400);
    }
    expect(said.length).toBeGreaterThan(5);
    expect(new Set(said)).toEqual(new Set(['zoom out']));
    done();
  });

  it('two fingers dragged side by side, the gap between them the same, neither zoom nor look', () => {
    const { canvas, said, send, done } = pointerRig();
    send('pointerdown', canvas, 1, 150, 400);
    send('pointerdown', canvas, 2, 250, 400);
    for (let i = 1; i <= 10; i += 1) {
      send('pointermove', canvas, 1, 150, 400 - i * 6);
      send('pointermove', canvas, 2, 250, 400 - i * 6);
    }
    send('pointerup', canvas, 1, 150, 340);
    send('pointerup', canvas, 2, 250, 340);
    expect(said).toEqual([]);
    done();
  });

  it('a pinch with one finger held nearly still zooms too', () => {
    const { canvas, said, send, done } = pointerRig();
    send('pointerdown', canvas, 1, 200, 500);
    send('pointerdown', canvas, 2, 200, 400);
    // The thumb is the anchor, and rolls a few pixels as the hand opens.
    send('pointermove', canvas, 1, 201, 504);
    send('pointermove', canvas, 1, 202, 508);
    for (let i = 1; i <= 10; i += 1) send('pointermove', canvas, 2, 200, 400 - i * 10);
    expect(said.length).toBeGreaterThan(5);
    expect(new Set(said)).toEqual(new Set(['zoom in']));
    done();
  });

  it('lifting one finger of a pinch leaves the other neither panning nor tapping', () => {
    const { canvas, said, send, done } = pointerRig();
    send('pointerdown', canvas, 1, 150, 400);
    send('pointerdown', canvas, 2, 250, 400);
    for (let i = 1; i <= 10; i += 1) {
      send('pointermove', canvas, 1, 150 - i * 6, 400);
      send('pointermove', canvas, 2, 250 + i * 6, 400);
    }
    send('pointerup', canvas, 2, 310, 400);
    const before = said.length;
    for (let i = 1; i <= 10; i += 1) send('pointermove', canvas, 1, 90 - i * 6, 400);
    send('pointerup', canvas, 1, 30, 400);
    expect(said.slice(before)).toEqual([]);
    done();
  });

  it('a finger put back down beside the one still there zooms again', () => {
    const { canvas, said, send, done } = pointerRig();
    send('pointerdown', canvas, 1, 150, 400);
    send('pointerdown', canvas, 2, 250, 400);
    for (let i = 1; i <= 10; i += 1) {
      send('pointermove', canvas, 1, 150 - i * 6, 400);
      send('pointermove', canvas, 2, 250 + i * 6, 400);
    }
    send('pointerup', canvas, 2, 310, 400);
    const before = said.length;
    send('pointerdown', canvas, 3, 310, 400);
    for (let i = 1; i <= 10; i += 1) {
      send('pointermove', canvas, 1, 90 + i * 6, 400);
      send('pointermove', canvas, 3, 310 - i * 6, 400);
    }
    const after = said.slice(before);
    expect(after.length).toBeGreaterThan(5);
    expect(new Set(after)).toEqual(new Set(['zoom out']));
    done();
  });
});

/**
 * Found in review of the first go at this, 1 January 2027: a finger was let
 * look around the moment its partner was still, so a pinch that one finger
 * led panned the park first and zoomed by less, where no two fingers had ever
 * panned it before. Two fingers that come down together are a pair: whatever
 * one of them does while the other is down, it is not a look-around.
 */
describe('two fingers that came down together never pan the park', () => {
  /** Every zoom multiplied up, and every look-around written down, apart from `said`, which keeps the taps. */
  const counting = (): { zoomed: () => number; looks: string[]; controls: { onPinch(delta: number): void; onLookDrag(dx: number, dy: number): void } } => {
    let zoomed = 1;
    const looks: string[] = [];
    return {
      zoomed: () => zoomed,
      looks,
      controls: { onPinch: (delta) => void (zoomed *= 1 + delta), onLookDrag: (dx, dy) => void looks.push(`${dx},${dy}`) },
    };
  };

  it('a pinch that one finger leads is only a zoom, and by the whole spread', () => {
    const { zoomed, looks, controls } = counting();
    const { canvas, said, send, done } = pointerRig({ controls });
    send('pointerdown', canvas, 1, 150, 400);
    send('pointerdown', canvas, 2, 250, 400);
    // The index finger sets off alone: 24 px, further than a tap may go, before the thumb has moved at all.
    for (let i = 1; i <= 4; i += 1) send('pointermove', canvas, 2, 250 + i * 6, 400);
    expect(looks).toEqual([]);
    // Then both spread, 60 px each.
    for (let i = 1; i <= 10; i += 1) {
      send('pointermove', canvas, 1, 150 - i * 6, 400);
      send('pointermove', canvas, 2, 274 + i * 6, 400);
    }
    send('pointerup', canvas, 1, 90, 400);
    send('pointerup', canvas, 2, 334, 400);
    expect(looks).toEqual([]);
    // 100 px apart when the second came down, 244 px apart at the end.
    expect(zoomed()).toBeCloseTo(2.44, 6);
    expect(said).toEqual([]);
    done();
  });

  it('a pinch with one finger going five times as far as the other is only a zoom too', () => {
    const { zoomed, looks, controls } = counting();
    const { canvas, said, send, done } = pointerRig({ controls });
    send('pointerdown', canvas, 1, 150, 400);
    send('pointerdown', canvas, 2, 250, 400);
    for (let i = 1; i <= 10; i += 1) {
      send('pointermove', canvas, 2, 250 + i * 10, 400);
      send('pointermove', canvas, 1, 150 - i * 2, 400);
    }
    send('pointerup', canvas, 1, 130, 400);
    send('pointerup', canvas, 2, 350, 400);
    expect(looks).toEqual([]);
    expect(zoomed()).toBeCloseTo(2.2, 6);
    expect(said).toEqual([]);
    done();
  });

  it('a finger sliding away from the tap it came down with pans nothing until the tap has lifted', () => {
    // A tap, and the edge of her hand dragging across the glass beside it.
    // These are also the fingers of a pinch whose thumb never leaves its
    // rest: the two cannot be told apart, and the tap is the one Jim asked
    // not to lose. What the slide may not do is move the park under the tap.
    const { zoomed, looks, controls } = counting();
    const { canvas, said, send, done } = pointerRig({ controls });
    send('pointerdown', canvas, 1, 200, 600);
    send('pointerdown', canvas, 2, 200, 400);
    send('pointermove', canvas, 1, 202, 600);
    for (let i = 1; i <= 12; i += 1) send('pointermove', canvas, 2, 200, 400 - i * 10);
    send('pointermove', canvas, 1, 204, 600);
    expect(looks).toEqual([]);
    expect(zoomed()).toBe(1);
    send('pointerup', canvas, 1, 204, 600);
    expect(said).toEqual(['tap 0.02,-0.50']);
    // Alone on the glass now, it is a drag like any other.
    send('pointermove', canvas, 2, 200, 270);
    expect(looks).toEqual(['0,-10']);
    done();
  });

  it('a pinch anchored on a thumb that never moves zooms once the thumb has outstayed a tap, by the whole spread', () => {
    // The same two fingers as the tap and the sliding hand above, and for as
    // long as a tap lasts nothing can tell them apart. A finger still there
    // after that was never the tap: it is what the pinch is anchored on.
    const { zoomed, looks, controls } = counting();
    const { canvas, said, send, done } = pointerRig({ controls });
    send('pointerdown', canvas, 1, 200, 600, { at: 0 });
    send('pointerdown', canvas, 2, 200, 400, { at: 10 });
    for (let i = 1; i <= 6; i += 1) send('pointermove', canvas, 2, 200, 400 - i * 10, { at: 10 + i * 90 });
    expect(zoomed()).toBe(1);
    send('pointermove', canvas, 1, 202, 600, { at: 560 });
    for (let i = 7; i <= 12; i += 1) send('pointermove', canvas, 2, 200, 400 - i * 10, { at: 10 + i * 90 });
    // 200 px apart when the second came down, and 320 px apart now, less the thumb's 2 px sideways.
    expect(zoomed()).toBeCloseTo(Math.hypot(2, 320) / 200, 6);
    send('pointerup', canvas, 1, 202, 600, { at: 1200 });
    send('pointerup', canvas, 2, 200, 280, { at: 1210 });
    expect(looks).toEqual([]);
    expect(said).toEqual([]);
    done();
  });

  it('a finger that had been resting since before the other came down is no anchor: still no zoom', () => {
    const { zoomed, looks, controls } = counting();
    const { canvas, send, done } = pointerRig({ controls });
    send('pointerdown', canvas, 1, 200, 600, { at: 0 });
    send('pointerdown', canvas, 2, 200, 400, { at: LATER });
    for (let i = 1; i <= 12; i += 1) send('pointermove', canvas, 2, 200, 400 - i * 10, { at: LATER + i * 90 });
    expect(zoomed()).toBe(1);
    expect(looks).toHaveLength(11);
    done();
  });

  it('three fingers down together: none of them pans while another is down', () => {
    const { looks, controls } = counting();
    const { canvas, send, done } = pointerRig({ controls });
    send('pointerdown', canvas, 1, 100, 500);
    send('pointerdown', canvas, 2, 200, 400);
    send('pointerdown', canvas, 3, 300, 500);
    for (let i = 1; i <= 6; i += 1) send('pointermove', canvas, 2, 200 + i * 10, 400 - i * 10);
    expect(looks).toEqual([]);
    done();
  });

  it('how long before is what makes a finger a resting one: a tap’s time, to the millisecond', () => {
    for (const [after, looked] of [
      [TAP_MAX_MILLISECONDS, []],
      [LATER, ['10,0', '10,0', '10,0', '10,0', '10,0']],
    ] as const) {
      const { looks, controls } = counting();
      const { canvas, send, drag, done } = pointerRig({ controls });
      send('pointerdown', canvas, 1, ...THUMB, { at: 0 });
      drag(canvas, 2, line([200, 400], [260, 400], 6), { at: after });
      expect(looks).toEqual(looked);
      done();
    }
  });

  it('a finger that has already dragged is with nobody: the next one to land looks around beside it', () => {
    // The first dragged off as a look-around and then stopped. It could no
    // longer be a tap when the second came down, however soon that was.
    const { looks, controls } = counting();
    const { canvas, send, drag, done } = pointerRig({ controls });
    drag(canvas, 1, line([100, 600], [130, 600], 3));
    looks.length = 0;
    drag(canvas, 2, line([200, 400], [260, 400], 6));
    expect(looks).toEqual(['10,0', '10,0', '10,0', '10,0', '10,0']);
    done();
  });

  it('a finger on a button over the park is with nobody: the one on the park looks around at once', () => {
    for (const buttonFirst of [true, false]) {
      const { looks, controls } = counting();
      const { canvas, chip, send, done } = pointerRig({ controls });
      if (buttonFirst) send('pointerdown', chip, 1, 350, 80);
      send('pointerdown', canvas, 2, 200, 400);
      if (!buttonFirst) send('pointerdown', chip, 1, 350, 80);
      for (let i = 1; i <= 6; i += 1) send('pointermove', canvas, 2, 200 + i * 10, 400);
      expect(looks).toEqual(['10,0', '10,0', '10,0', '10,0', '10,0']);
      done();
    }
  });
});

describe('what a tap is has not moved', () => {
  it('two taps in one place, soon enough, are a double-tap', () => {
    const { canvas, said, tap, done } = pointerRig();
    tap(canvas, 1, 200, 400, { at: 0 });
    tap(canvas, 1, 204, 400, { at: 200 });
    expect(said).toEqual(['tap 0.00,0.00', 'double-tap 0.02,0.00']);
    done();
  });

  it('a finger alone that is held too long, or dragged, is no tap', () => {
    const { canvas, said, send, drag, done } = pointerRig();
    send('pointerdown', canvas, 1, 200, 400, { at: 0 });
    send('pointerup', canvas, 1, 200, 400, { at: TAP_MAX_MILLISECONDS + 10 });
    drag(canvas, 2, line([200, 400], [200 + TAP_MAX_DRIFT_PX + 1, 400], 1));
    send('pointerup', canvas, 2, 200 + TAP_MAX_DRIFT_PX + 1, 400);
    expect(said).toEqual([`look ${TAP_MAX_DRIFT_PX + 1},0`]);
    done();
  });
});
