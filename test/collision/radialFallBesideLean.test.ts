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
 * so does the face; the box may not push her on any frame, her capsule may
 * never be in it, and she may never end up stood on it. Measured against her
 * twin's hop in a world with no box, so the push is exactly what the box did.
 *
 * On the old engine this drove `scripts/playerSim.mts` and read the wedge
 * rescue's own depth (`standing.ts`'s `wedgeDepth`), with controls that were
 * knobs on that copy (the hop along world `y`; a sideways half a frame late).
 * Her body has neither knob nor rescue: she is a capsule cast along her own
 * up. So this is now a test of the **outcome**, on the real `Player`
 * (`hopBeside.ts`), with "in it" asked of Rapier (`contactCollider`). The
 * plumb box beside it (`plumbBesideRadialHop.test.ts`) is the case that does
 * push her, and is this file's control that a push can be seen.
 */

describe('a hop beside a box leaning with the planet, 26 degrees out', () => {
  for (const [face, side] of [['downhill', 1], ['uphill', -1]] as const) {
    it(`is never pushed by its ${face} face, never in it, never stood on it, at 12-120 fps`, () => {
      for (const dt of [1 / 60, MAX_FRAME_DELTA, 1 / 30, 1 / 120]) {
        const fps = Math.round(1 / dt);
        const hop = hopBeside({ nearX: RIM, side, lean: 'planet', dt });
        process.stderr.write(
          `radialFallBesideLean: at ${fps} fps, ${face} face: pushed ${hop.push.toFixed(4)} m, in it ${hop.wedged.toFixed(4)} m, ` +
            `set down ${hop.setDown.toFixed(4)} m from her twin, ${hop.airborne} frames up${hop.perched ? ', STOOD ON IT' : ''}\n`,
        );
        expect(hop.airborne * dt, `${fps} fps, ${face}: the hop happened`).toBeGreaterThan(0.5);
        expect(hop.landed, `${fps} fps, ${face}: landed`).toBe(true);
        expect(hop.freeDrift, `${fps} fps: her twin set down where it took off`).toBeLessThan(0.01);
        expect(hop.push, `${fps} fps, ${face}: pushed`).toBeLessThan(0.001);
        expect(hop.wedged, `${fps} fps, ${face}: in it at a frame's end`).toBeLessThan(0.001);
        expect(hop.perched, `${fps} fps, ${face}: stood on it`).toBe(false);
      }
    });
  }

  it('control: at the origin, where nothing leans, both faces are clean', () => {
    for (const side of [1, -1] as const) {
      const hop = hopBeside({ nearX: 0.6 * side, side, lean: 'planet', dt: 1 / 60 });
      expect(hop.airborne).toBeGreaterThan(30);
      expect(hop.push).toBeLessThan(0.001);
      expect(hop.wedged).toBeLessThan(0.001);
    }
  });
});
