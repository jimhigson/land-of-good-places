import { describe, expect, it } from 'vitest';
import { ShelfScroll } from '../../src/ui/dexShelfScroll.ts';

/**
 * `dexShelfScroll.ts` — how the 3D Cute-o-dex shelf moves under a finger, a
 * wheel and a glide. It moves the shelf in the frame that draws it, which is
 * the whole of the fix for the shelf that swam about; these hold it to feeling
 * like a phone's own list.
 */

const VIEW = 500;
const MAX = 3000;

function scroller(): ShelfScroll {
  const scroll = new ShelfScroll();
  scroll.setRange(MAX, VIEW, 2);
  return scroll;
}

/** Drags from `y0` to `y1` over `seconds` in 60 Hz steps, starting at `t`. Returns the time it ended. */
function drag(scroll: ShelfScroll, t: number, y0: number, y1: number, seconds: number): number {
  scroll.grab(t, y0);
  const steps = Math.max(1, Math.round(seconds * 60));
  for (let i = 1; i <= steps; i += 1) scroll.drag(t + (i / steps) * seconds, y0 + ((y1 - y0) * i) / steps);
  return t + seconds;
}

/** Steps the clock until the shelf stops (or `limit` seconds pass). */
function settle(scroll: ShelfScroll, t: number, limit = 5): number {
  let now = t;
  while (scroll.step(now) && now < t + limit) now += 1 / 60;
  return now;
}

describe('ShelfScroll', () => {
  it('follows a finger exactly while it is down', () => {
    const scroll = scroller();
    scroll.glideTo(0, 1000, 0);
    scroll.grab(1, 400);
    scroll.drag(1.05, 300);
    expect(scroll.pos).toBe(1100);
    scroll.drag(1.1, 450);
    expect(scroll.pos).toBe(950);
  });

  it('flies on when a moving finger lets go, slows down, and stops on a device pixel', () => {
    const scroll = scroller();
    scroll.glideTo(0, 1000, 0);
    // 300 px up the screen in a tenth of a second: 3000 px/s down the shelf.
    const end = drag(scroll, 1, 400, 100, 0.1);
    scroll.release(end);
    expect(scroll.moving).toBe(true);
    expect(scroll.flingSpeed(end)).toBeGreaterThan(2000);
    settle(scroll, end);
    expect(scroll.moving).toBe(false);
    // About speed x 0.325 s further on — the kinetic scrolling constant.
    expect(scroll.pos).toBeGreaterThan(1300 + 700);
    expect(scroll.pos).toBeLessThan(1300 + 1100);
    expect(Number.isInteger(scroll.pos * 2)).toBe(true);
    expect(scroll.flingSpeed(end + 10)).toBe(0);
  });

  it('stays put when the finger stopped before it lifted', () => {
    const scroll = scroller();
    scroll.glideTo(0, 1000, 0);
    const end = drag(scroll, 1, 400, 100, 0.1);
    scroll.drag(end + 0.3, 100);
    scroll.release(end + 0.3);
    expect(scroll.moving).toBe(false);
    expect(scroll.pos).toBe(1300);
  });

  it('gives way past the top, less than the finger moved, and springs back to it', () => {
    const scroll = scroller();
    const end = drag(scroll, 1, 100, 400, 0.5);
    expect(scroll.pos).toBeLessThan(0);
    expect(scroll.pos).toBeGreaterThan(-300);
    scroll.release(end + 0.2);
    settle(scroll, end + 0.2);
    expect(scroll.pos).toBe(0);
    expect(scroll.moving).toBe(false);
  });

  it('bounces off the bottom when a fling runs into it, and rests at the end', () => {
    const scroll = scroller();
    scroll.glideTo(0, MAX - 100, 0);
    const end = drag(scroll, 1, 400, 100, 0.1);
    scroll.release(end);
    let furthest = 0;
    let t = end;
    while (scroll.step(t) && t < end + 5) {
      furthest = Math.max(furthest, scroll.pos);
      t += 1 / 60;
    }
    expect(furthest).toBeGreaterThan(MAX);
    expect(scroll.pos).toBe(MAX);
  });

  it('follows a trackpad exactly, glides a mouse wheel notch, and never leaves its ends', () => {
    const scroll = scroller();
    scroll.wheel(0, 12);
    expect(scroll.pos).toBe(12);
    expect(scroll.moving).toBe(false);
    scroll.wheel(1, 100);
    expect(scroll.moving).toBe(true);
    settle(scroll, 1);
    expect(scroll.pos).toBe(112);
    scroll.wheel(3, -5000);
    settle(scroll, 3);
    expect(scroll.pos).toBe(0);
  });

  it('jumps or glides to a target, clamped to the shelf', () => {
    const scroll = scroller();
    scroll.glideTo(0, 99999, 0);
    expect(scroll.pos).toBe(MAX);
    scroll.glideTo(1, 500, 0.3);
    expect(scroll.moving).toBe(true);
    settle(scroll, 1);
    expect(scroll.pos).toBe(500);
  });

  it('stops dead under a finger that lands on a moving shelf', () => {
    const scroll = scroller();
    scroll.glideTo(0, 1000, 0);
    const end = drag(scroll, 1, 400, 100, 0.1);
    scroll.release(end);
    scroll.step(end + 0.1);
    const where = scroll.pos;
    scroll.grab(end + 0.1, 300);
    expect(scroll.moving).toBe(false);
    expect(scroll.pos).toBe(where);
  });
});
