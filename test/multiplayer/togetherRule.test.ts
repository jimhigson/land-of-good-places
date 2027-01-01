import { describe, expect, it } from 'vitest';
import { CAMERA_ZOOM_MAX, CAMERA_ZOOM_MIN } from '../../src/core/constants';
import {
  COMFORT_ZOOM,
  decide,
  decideAfresh,
  eased,
  fitZoom,
  HOLD_SECONDS,
  JOIN_SPARE,
  metresPerPixel,
  pictureHalf,
  ROOM_ABOVE,
  ROOM_BESIDE,
  sharedZoom,
  zoomForScale,
  type TogetherState,
} from '../../src/game/views/togetherRule';

const wide = pictureHalf(1280, 720, { across: 0, up: 0 });
const tall = pictureHalf(720, 1280, { across: 0, up: 0 });
const DT = 1 / 60;

/** How far apart across a wide screen two children just fit at `zoom`. */
const reach = (zoom: number): number => 2 * (wide.across / zoom - ROOM_BESIDE);
const fitAt = (across: number): number => fitZoom(across, 0, wide.across, wide.up);

/** `seconds` of frames with the children `across` metres apart; the answers as they went. */
function run(state: TogetherState, across: number, seconds: number, apart = false): boolean[] {
  const answers: boolean[] = [];
  for (let t = 0; t < seconds; t += DT) answers.push(decide(state, fitAt(across), apart, DT));
  return answers;
}

/** When two children on foot share one picture: `game/views/togetherRule.ts`. */
describe('one picture when close', () => {
  it('holds both children at the zoom it says, on both axes, with room round each', () => {
    const fit = fitZoom(20, 6, wide.across, wide.up);
    // At that zoom the picture's half is at least each child's distance from the middle and her room.
    expect(wide.across / fit).toBeGreaterThanOrEqual(10 + ROOM_BESIDE - 1e-9);
    expect(wide.up / fit).toBeGreaterThanOrEqual(3 + ROOM_ABOVE - 1e-9);
    // And one of the two is exactly at the limit.
    const slack = Math.min(wide.across / fit - (10 + ROOM_BESIDE), wide.up / fit - (3 + ROOM_ABOVE));
    expect(slack).toBeCloseTo(0, 9);
    // Which way they are apart does not matter.
    expect(fitZoom(-20, -6, wide.across, wide.up)).toBe(fit);
  });

  it('takes its limits from what the screen shows: a tall screen splits sooner across, later up', () => {
    expect(fitZoom(30, 0, tall.across, tall.up)).toBeLessThan(fitZoom(30, 0, wide.across, wide.up));
    expect(fitZoom(0, 20, tall.across, tall.up)).toBeGreaterThan(fitZoom(0, 20, wide.across, wide.up));
  });

  it('is joined at the start when they stand together, and split when they start far apart', () => {
    const state: TogetherState = { joined: false, held: 9 };
    expect(decideAfresh(state, fitAt(1.6), false)).toBe(true);
    expect(state.held).toBe(0);
    expect(decideAfresh(state, fitAt(reach(CAMERA_ZOOM_MIN) + 5), false)).toBe(false);
    // Different spaces, however near.
    expect(decideAfresh(state, fitAt(1.6), true)).toBe(false);
  });

  it('stays joined as they walk apart until they no longer fit at the furthest-out zoom, then splits', () => {
    const state: TogetherState = { joined: true, held: HOLD_SECONDS };
    const limit = reach(CAMERA_ZOOM_MIN);
    expect(limit).toBeGreaterThan(30);
    expect(run(state, limit - 0.5, 2).every(Boolean)).toBe(true);
    expect(decide(state, fitAt(limit + 0.5), false, DT)).toBe(false);
  });

  it('joins again only once they fit with room to spare', () => {
    const state: TogetherState = { joined: false, held: HOLD_SECONDS };
    const limit = reach(CAMERA_ZOOM_MIN);
    const spare = reach(CAMERA_ZOOM_MIN * JOIN_SPARE);
    expect(spare).toBeLessThan(limit - 3);
    // Between the two limits: as it was, whichever that is.
    expect(run(state, (limit + spare) / 2, 3).some(Boolean)).toBe(false);
    expect(decide(state, fitAt(spare - 0.5), false, DT)).toBe(true);
    expect(run(state, (limit + spare) / 2, 3).every(Boolean)).toBe(true);
  });

  it('does not flicker for a child walking to and fro across a limit', () => {
    const state: TogetherState = { joined: true, held: HOLD_SECONDS };
    const limit = reach(CAMERA_ZOOM_MIN);
    const spare = reach(CAMERA_ZOOM_MIN * JOIN_SPARE);
    let changes = 0;
    let was = state.joined;
    // Ten seconds, crossing both limits four times a second.
    for (let t = 0; t < 10; t += DT) {
      const across = (limit + spare) / 2 + (limit - spare) * Math.sin(t * 8 * Math.PI);
      const now = decide(state, fitAt(across), false, DT);
      if (now !== was) changes += 1;
      was = now;
    }
    // Never more than one change in each hold.
    expect(changes).toBeGreaterThan(0);
    expect(changes).toBeLessThanOrEqual(Math.ceil(10 / HOLD_SECONDS));
  });

  it('holds each answer for its least time, but splits at once for different spaces', () => {
    const state: TogetherState = { joined: true, held: 0 };
    const far = reach(CAMERA_ZOOM_MIN) + 10;
    const early = run(state, far, HOLD_SECONDS - 0.1);
    expect(early.every(Boolean)).toBe(true);
    expect(run(state, far, 0.3).at(-1)).toBe(false);

    const close: TogetherState = { joined: true, held: 0 };
    expect(decide(close, fitAt(1.6), true, DT)).toBe(false);
    expect(close.held).toBe(0);
    // And together again in one space: joined once the hold is up, not before.
    expect(run(close, 1.6, HOLD_SECONDS - 0.1).some(Boolean)).toBe(false);
    expect(run(close, 1.6, 0.3).at(-1)).toBe(true);
    // Apart never joins, however long.
    expect(run({ joined: false, held: 99 }, 1.6, 3, true).some(Boolean)).toBe(false);
  });

  it('zooms the shared picture out as they separate and in as they close, never closer than the ordinary framing', () => {
    const near = sharedZoom(fitAt(1.6), COMFORT_ZOOM);
    const mid = sharedZoom(fitAt(30), COMFORT_ZOOM);
    const far = sharedZoom(fitAt(reach(CAMERA_ZOOM_MIN)), COMFORT_ZOOM);
    expect(near).toBe(COMFORT_ZOOM);
    expect(mid).toBeLessThan(near);
    expect(mid).toBeGreaterThan(far);
    expect(far).toBeCloseTo(CAMERA_ZOOM_MIN, 9);
    // Just joined: at, or all but at, the furthest-out zoom.
    expect(sharedZoom(fitAt(reach(CAMERA_ZOOM_MIN * JOIN_SPARE)), COMFORT_ZOOM)).toBeCloseTo(CAMERA_ZOOM_MIN * JOIN_SPARE, 9);
    // Never outside what the camera allows.
    expect(sharedZoom(0.01, COMFORT_ZOOM)).toBe(CAMERA_ZOOM_MIN);
    expect(sharedZoom(99, 99)).toBe(CAMERA_ZOOM_MAX);
  });

  it('keeps a zoom a child chose, giving way only as far as keeps both in the picture', () => {
    // Chosen closer than the ordinary framing: kept while they fit at it.
    expect(sharedZoom(fitAt(1.6), 2.5)).toBe(2.5);
    // They walk apart: only as far out as holds them.
    const fit = fitAt(30);
    expect(sharedZoom(fit, 2.5)).toBe(fit);
    // Chosen further out than needed: kept.
    expect(sharedZoom(fitAt(1.6), 0.6)).toBe(0.6);
  });

  it('turns a zoom into metres a pixel and back, for a half as for the whole screen', () => {
    const scale = metresPerPixel(0.5, 1280, 720);
    // The whole picture's height in metres over its height in pixels.
    expect(scale).toBeCloseTo((2 * wide.up) / 0.5 / 720, 12);
    expect(zoomForScale(scale, 1280, 720)).toBeCloseTo(0.5, 12);
    // A half of the screen shows the same scale at the zoom this says.
    for (const [w, h] of [[640, 720], [720, 640], [1280, 360]] as const) {
      expect(metresPerPixel(zoomForScale(scale, w, h), w, h)).toBeCloseTo(scale, 12);
    }
  });

  it('eases from 0 to 1 without overshooting', () => {
    expect(eased(-1)).toBe(0);
    expect(eased(0)).toBe(0);
    expect(eased(0.5)).toBeCloseTo(0.5, 12);
    expect(eased(1)).toBe(1);
    expect(eased(2)).toBe(1);
    for (let t = 0; t < 1; t += 0.05) expect(eased(t + 0.05)).toBeGreaterThanOrEqual(eased(t));
  });
});
