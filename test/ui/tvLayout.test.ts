import { describe, expect, it } from 'vitest';
import { tvLayout, type ScreenBox } from '../../src/ui/TvSubtitles.ts';
import { TV_SCREEN_HEIGHT, TV_SCREEN_WIDTH } from '../../src/world/hotel/tv/tvSet.ts';

/**
 * `tvLayout` — where the telly, the remote and the subtitles go while she
 * watches. Jim, 21 Dec 2026: the subtitles are never on the picture, the
 * remote goes to the side at the bottom. The telly is fitted inside `clear`
 * (`SuiteTv.fit`), so these three boxes never overlapping, at any window
 * size, is the promise that neither the words nor the remote covers it.
 *
 * And Jim, 21 Dec 2026: *"I want the field of view narrower, so the tv takes
 * up more of the display - should not be below 60% of the device screen"*.
 * `picture` is the least the picture is drawn at (`SuiteTv.fit` zooms in to
 * it), so it being 60% of the width, in the clear box, is that promise.
 */

/** The game's own sizes: `html`'s font-size clamp, and the subtitle pill's line and padding at `--lgp-text-md`. */
function sizesFor(width: number, height: number) {
  const rem = Math.min(38, Math.max(20, 0.0062 * width + 0.0055 * height + 8));
  return { width, height, rem, line: 1.125 * 1.25 * rem, pad: 0.4 * rem, pictureTallPerWide: TV_SCREEN_HEIGHT / TV_SCREEN_WIDTH };
}

const area = (a: ScreenBox, b: ScreenBox): number =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

const inside = (box: ScreenBox, outer: ScreenBox): boolean =>
  box.left >= outer.left - 1e-9 && box.top >= outer.top - 1e-9 && box.right <= outer.right + 1e-9 && box.bottom <= outer.bottom + 1e-9;

const inWindow = (box: ScreenBox): boolean =>
  box.left >= 0 && box.top >= 0 && box.right <= 1 && box.bottom <= 1 && box.right > box.left && box.bottom > box.top;

const WINDOWS: ReadonlyArray<readonly [number, number]> = [
  [1280, 800],
  [844, 390],
  [390, 844],
  [1920, 1080],
  [1024, 1366],
  [667, 375],
  [375, 667],
  [800, 800],
];

describe('tvLayout', () => {
  it('the overlap measure sees an overlap (control)', () => {
    const { clear } = tvLayout(sizesFor(1280, 800));
    expect(area(clear, clear)).toBeGreaterThan(0);
  });

  for (const [width, height] of WINDOWS) {
    it(`${width}x${height}: telly, remote and subtitles each in the window, none over another`, () => {
      const { clear, remote, subtitles } = tvLayout(sizesFor(width, height));
      expect(inWindow(clear), 'clear').toBe(true);
      expect(inWindow(remote), 'remote').toBe(true);
      expect(inWindow(subtitles), 'subtitles').toBe(true);
      expect(area(clear, subtitles), 'telly and subtitles').toBe(0);
      expect(area(clear, remote), 'telly and remote').toBe(0);
      expect(area(remote, subtitles), 'remote and subtitles').toBe(0);
    });

    it(`${width}x${height}: the picture at least 60% of the window's width, in the clear box, the telly's shape`, () => {
      const { picture, clear } = tvLayout(sizesFor(width, height));
      expect(picture.right - picture.left, 'width of the window').toBeGreaterThanOrEqual(0.6 - 1e-9);
      expect(inside(picture, clear), 'in the clear box').toBe(true);
      expect(((picture.bottom - picture.top) * height) / ((picture.right - picture.left) * width)).toBeCloseTo(TV_SCREEN_HEIGHT / TV_SCREEN_WIDTH, 6);
    });

    it(`${width}x${height}: the subtitles centred, along the bottom, the remote in the bottom right corner`, () => {
      const { remote, subtitles, clear } = tvLayout(sizesFor(width, height));
      expect((subtitles.left + subtitles.right) / 2).toBeCloseTo(0.5, 6);
      expect(subtitles.top).toBeGreaterThan(clear.bottom);
      expect(remote.left).toBeGreaterThan(0.5);
      expect(remote.bottom).toBeGreaterThan(0.95);
    });
  }

  it('wider than tall: the subtitles sit on the bottom beside the remote; upright: just over it', () => {
    const wide = tvLayout(sizesFor(844, 390));
    expect(wide.subtitles.bottom).toBeCloseTo(wide.remote.bottom, 6);
    const tall = tvLayout(sizesFor(390, 844));
    expect(tall.subtitles.bottom).toBeLessThan(tall.remote.top);
  });
});
