import { describe, expect, it } from 'vitest';
import { MAX_FRAME_DELTA } from '../../src/core/constants.ts';
import { RIM, hopBeside } from './hopBeside.ts';

/**
 * **A hop beside a solid that leans with the planet is never pushed by it**
 * (#832, the reason the sphere re-port was asked for) — on her body (#891).
 *
 * A box stood on the planet's own up at the park's rim, 26 degrees out — the
 * lean every solid in the park is drawn with since #832 — and a child stood
 * 1 cm from one of its faces, who hops straight up. Her hop goes along the up,
 * so does the face: the box may not push her on any frame, her capsule may
 * never be in it, she may never end up stood on it, and she is in the air for
 * as long as her twin is. Measured against her twin's hop in a world with no
 * box, both from where each stood to hop, so the push is exactly what the box
 * did and nothing else (`hopBeside.ts`).
 *
 * On the old engine this drove `scripts/playerSim.mts` and read the wedge
 * rescue's own depth, with controls that were knobs on that copy (the hop along
 * world `y`; a sideways half a frame late). Her body has neither knob nor
 * rescue: she is a capsule swept along her own up. So this asks the outcome,
 * and its control is the mutation it was proved against: with the controller's
 * snap-to-ground left on while she is in the air, a wall beside her read as
 * ground, snapped her down mid-fall and cut the hop to 40 frames against her
 * twin's 46 (push 0.5411 m at 60 fps, the origin and the rim alike).
 */

const BOTH = [['downhill', 1], ['uphill', -1]] as const;

describe('a hop beside a box leaning with the planet', () => {
  for (const [place, nearX] of [['at the origin, where nothing leans', 0.6], ['26 degrees out', RIM]] as const) {
    for (const [face, side] of BOTH) {
      it(`${place}: is never pushed by its ${face} face, never in it, never stood on it, at 12-120 fps`, () => {
        for (const dt of [1 / 60, MAX_FRAME_DELTA, 1 / 30, 1 / 120]) {
          const fps = Math.round(1 / dt);
          const hop = hopBeside({ nearX, side, lean: 'planet', dt });
          process.stderr.write(
            `radialFallBesideLean: ${place}, ${face} face, ${fps} fps: pushed ${hop.push.toFixed(4)} m, set down ${hop.setDown.toFixed(4)} m from her twin, ` +
              `in it ${hop.wedged.toFixed(4)} m, ${hop.airborne} frames up (twin ${hop.twinAirborne})${hop.perched ? ', STOOD ON IT' : ''}\n`,
          );
          const at = `${fps} fps, ${face}`;
          expect(hop.twinAirborne * dt, `${at}: the hop happened`).toBeGreaterThan(0.5);
          expect(Math.abs(hop.airborne - hop.twinAirborne), `${at}: frames in the air against her twin's`).toBeLessThanOrEqual(2);
          expect(hop.landed, `${at}: landed`).toBe(true);
          expect(hop.freeDrift, `${at}: her twin set down where it took off`).toBeLessThan(0.01);
          expect(hop.push, `${at}: pushed`).toBeLessThan(0.02);
          expect(hop.setDown, `${at}: set down`).toBeLessThan(0.005);
          expect(hop.wedged, `${at}: in it at a frame's end`).toBeLessThan(0.005);
          expect(hop.perched, `${at}: stood on it`).toBe(false);
        }
      });
    }
  }
});
