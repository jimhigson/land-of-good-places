import { describe, expect, it } from 'vitest';
import { MAX_FRAME_DELTA } from '../../src/core/constants.ts';
import { RIM, hopBeside } from './hopBeside.ts';

/**
 * **A hop beside a solid standing plumb sets her down where she took off**
 * (#842, seed 8's carriage 1) — on her body (#891).
 *
 * Her hop runs along the planet's up, so at the park's rim it leans out from
 * the middle: up, she drifts outward; down, back in. A solid standing plumb —
 * its sides along world `y` — leans across that line. On the face further from
 * the middle than she is, the way up presses her into it and is refused; the
 * way down is free. Taken again, every hop set her down nearer the middle by
 * what the face refused: seed 8's carriage 1, 100 m out, a third of a metre a
 * hop until she came down beside the carriage.
 *
 * On the old engine the fix was a mechanism (`Player.flightRefused`, what a
 * solid refused going up handed back against the way down), with a control that
 * was a knob on that copy. Her body has neither, so this asks the outcome:
 * beside either face, at every frame clock, she is set down where her twin with
 * no box was, in the air as long as it was.
 *
 * **One case is red on a real defect, and is `it.fails` so it says so on every
 * run and goes red the day it is fixed.** Standing on the plumb box's inner
 * face (the box further out than she is) 96 m out, her hop is cut short — 23
 * frames in the air against her twin's 48 at 60 fps — and she is set down
 * 0.1667 m from where the twin is (0.3458 m at 12 fps, 0.2759 m at 30, 0.0927 m
 * at 120): from her frame the plumb face leans over her by the planet's 26
 * degrees, so rising along her up she is pressed into it, slides up it, and
 * nothing hands the loss back against the way down. That is seed 8's carriage
 * again, a sixth of a metre a hop instead of a third. The other face, and the
 * origin where nothing leans, are clean (set down ≤ 0.0077 m).
 */

const FRAME_CLOCKS = [1 / 60, MAX_FRAME_DELTA, 1 / 30, 1 / 120] as const;
const BOX = { halfX: 0.6, halfZ: 1.5, height: 3 } as const;

/** Every frame clock, one face: the worst the hop did, against her twin's. */
function worst(nearX: number, side: 1 | -1): { setDown: number; airDiff: number; wedged: number; freeDrift: number; landed: boolean; perched: boolean } {
  let out = { setDown: 0, airDiff: 0, wedged: 0, freeDrift: 0, landed: true, perched: false };
  for (const dt of FRAME_CLOCKS) {
    const hop = hopBeside({ nearX, side, lean: 'plumb', dt, box: BOX });
    const fps = Math.round(1 / dt);
    process.stderr.write(
      `plumbBesideRadialHop: ${nearX < 1 ? 'origin' : '26 degrees out'}, ${side > 0 ? 'box further out' : 'box nearer the middle'}, ${fps} fps: ` +
        `set down ${hop.setDown.toFixed(4)} m from her twin, ${hop.airborne} frames up (twin ${hop.twinAirborne}), in it ${hop.wedged.toFixed(4)} m\n`,
    );
    out = {
      setDown: Math.max(out.setDown, hop.setDown),
      airDiff: Math.max(out.airDiff, Math.abs(hop.airborne - hop.twinAirborne)),
      wedged: Math.max(out.wedged, hop.wedged),
      freeDrift: Math.max(out.freeDrift, hop.freeDrift),
      landed: out.landed && hop.landed,
      perched: out.perched || hop.perched,
    };
  }
  return out;
}

function expectSetDownWhereSheTookOff(nearX: number, side: 1 | -1): void {
  const hop = worst(nearX, side);
  expect(hop.landed, 'landed').toBe(true);
  expect(hop.freeDrift, 'her twin set down where it took off').toBeLessThan(0.01);
  expect(hop.setDown, 'set down').toBeLessThan(0.02);
  expect(hop.airDiff, 'frames in the air against her twin\'s').toBeLessThanOrEqual(2);
  expect(hop.wedged, 'in it at a frame\'s end').toBeLessThan(0.005);
  expect(hop.perched, 'stood on it').toBe(false);
}

describe('a hop beside a plumb box', () => {
  for (const [face, side] of [['further-out', 1], ['nearer-the-middle', -1]] as const) {
    it(`at the origin, where nothing leans, with the box ${face}, sets her down where she took off`, () => {
      expectSetDownWhereSheTookOff(0.6, side);
    });
  }

  it('26 degrees out, with the box nearer the middle than she is, sets her down where she took off', () => {
    expectSetDownWhereSheTookOff(RIM, -1);
  });

  // The defect described above. Remove `.fails` when `CharacterBody` hands back
  // what a plumb face refuses going up; this will go red the day it is true.
  it.fails('26 degrees out, with the box further out than she is, sets her down where she took off (DEFECT: 0.1667 m short at 60 fps)', () => {
    expectSetDownWhereSheTookOff(RIM, 1);
  });
});
