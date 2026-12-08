import { describe, expect, it } from 'vitest';
import { MAX_FRAME_DELTA } from '../../src/core/constants.ts';
import { RIM, hopBeside } from './hopBeside.ts';

/**
 * **A hop beside a solid standing plumb sets her down where she took off**
 * (#842, seed 8's carriage 1) — on her body (#891).
 *
 * Her hop runs along the planet's up, so at the park's rim it leans out from
 * the middle: up, she drifts outward; down, back in. A solid standing plumb —
 * its sides along world `y` — leans across that line. On its downhill face
 * (further from the middle) the way up presses her into it and is refused;
 * the way down is free. Taken again, every hop set her down nearer the
 * middle by what the face refused: seed 8's carriage 1, 100 m out, a third of
 * a metre a hop until she came down beside the carriage.
 *
 * On the old engine this drove `scripts/playerSim.mts`, and the fix was a
 * mechanism (`Player.flightRefused`, what a solid refused going up handed back
 * against the way down) with a control that was a knob on that copy. Her body
 * has neither. So this is now a test of the **outcome**, on the real `Player`
 * (`hopBeside.ts`): beside either face, at every frame clock, she is set down
 * where her twin with no box was.
 */

describe('a hop beside a plumb box, 26 degrees out', () => {
  for (const [face, side] of [['downhill', 1], ['uphill', -1]] as const) {
    it(`beside its ${face} face, sets her down where she took off, at 12-120 fps`, () => {
      for (const dt of [1 / 60, MAX_FRAME_DELTA, 1 / 30, 1 / 120]) {
        const fps = Math.round(1 / dt);
        const hop = hopBeside({ nearX: RIM, side, lean: 'plumb', dt, box: { halfX: 0.6, halfZ: 1.5, height: 3 } });
        process.stderr.write(
          `plumbBesideRadialHop: at ${fps} fps, ${face} face: set down ${hop.setDown.toFixed(4)} m from her twin's landing ` +
            `(pushed up to ${hop.push.toFixed(4)} m on the way; in it ${hop.wedged.toFixed(4)} m)\n`,
        );
        expect(hop.airborne * dt, `${fps} fps, ${face}: the hop happened`).toBeGreaterThan(0.5);
        expect(hop.landed, `${fps} fps, ${face}: landed`).toBe(true);
        expect(hop.freeDrift, `${fps} fps: her twin set down where it took off`).toBeLessThan(0.01);
        expect(hop.setDown, `${fps} fps, ${face}: set down`).toBeLessThan(0.01);
      }
    });
  }

  it('control: at the origin, where nothing leans, both faces are clean', () => {
    for (const side of [1, -1] as const) {
      const hop = hopBeside({ nearX: 0.6 * side, side, lean: 'plumb', dt: 1 / 60, box: { halfX: 0.6, halfZ: 1.5, height: 3 } });
      expect(hop.airborne).toBeGreaterThan(30);
      expect(hop.setDown).toBeLessThan(0.001);
    }
  });
});
